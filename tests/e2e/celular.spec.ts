import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";

// Tela de celular: menu em blocos no lugar do cabeçalho, topo da agenda em duas linhas,
// grade compacta, "ver só este profissional" e gestos (pinça e deslizar).

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const env = Object.fromEntries(
  readFileSync(".env.development.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

// Com um dia na URL: "/agenda" sozinho, no celular, troca a semana pelo dia de hoje logo
// depois de abrir (e a grade recriada perderia o que o teste já tivesse feito).
async function abrirAgenda(page: Page, caminho = "/agenda?dia=2026-12-08") {
  await page.goto(caminho);
  await expect(page.locator("section").first()).toBeVisible();
  await expect(page.locator("[data-altura-medida]")).toBeAttached();
}

/** Pinça com dois dedos ao redor de (x, y): de `de` a `para` px de distância entre eles. */
async function pinca(page: Page, x: number, y: number, de: number, para: number) {
  const cdp = await page.context().newCDPSession(page);
  const dedos = (d: number) => [
    { x: x - d / 2, y, id: 0 },
    { x: x + d / 2, y, id: 1 },
  ];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: dedos(de) });
  for (let i = 1; i <= 5; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: dedos(de + ((para - de) * i) / 5) });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

/** Um dedo deslizando rápido na horizontal. */
async function deslizar(page: Page, x: number, y: number, dx: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 0 }] });
  for (let i = 1; i <= 4; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + (dx * i) / 4, y, id: 0 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

test("sem cabeçalho: o botão do menu abre a navegação em tela inteira", async ({ page }) => {
  await abrirAgenda(page);
  await expect(page.locator("[data-cabecalho-app]")).toBeHidden();
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  const menu = page.getByRole("dialog", { name: "Menu" });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("link", { name: "Notificações" })).toBeVisible();
  await expect(menu.getByRole("button", { name: "Sair" })).toBeVisible();
  await menu.getByRole("link", { name: "Pacientes" }).click();
  await expect(page).toHaveURL(/\/pacientes/);
  await expect(menu).toBeHidden();
});

test("topo em duas linhas: marca, Hoje e Dia/Semana; setas de dia em dia ou de semana em semana", async ({ page }) => {
  await abrirAgenda(page, "/agenda?dia=2026-12-08");
  const topo = page.locator("[data-cabecalho-celular]");
  await expect(page.locator("[data-barra-agenda]")).toBeHidden();
  await expect(topo.getByRole("img", { name: /Nurture/i })).toBeVisible();
  await expect(topo.getByRole("link", { name: "Hoje", exact: true })).toBeVisible();
  await expect(topo.getByRole("button", { name: /^Aniversários/ })).toBeVisible();
  await expect(topo.getByRole("heading", { name: "Ter, 8 dez" })).toBeVisible();
  await expect(page.locator("section").first().getByText("9h", { exact: true })).toBeVisible();

  await topo.getByRole("link", { name: "Próximo dia" }).click();
  await expect(page).toHaveURL(/dia=2026-12-09/);
  await topo.getByRole("link", { name: "Semana", exact: true }).click();
  await expect(page).toHaveURL(/semana=2026-12-07/);
  await expect(topo.getByRole("link", { name: "Semana", exact: true })).toHaveAttribute("aria-current", "page");
  await topo.getByRole("link", { name: "Próxima semana" }).click();
  await expect(page).toHaveURL(/semana=2026-12-14/);
  await topo.getByRole("link", { name: "Dia", exact: true }).click();
  await expect(page).toHaveURL(/dia=2026-12-14/);
});

test("menu em blocos: Filtros e Visualização abrem painéis; ADM vê as configurações", async ({ page }) => {
  await abrirAgenda(page);
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  const menu = page.getByRole("dialog", { name: "Menu" });
  const agenda = menu.getByRole("region", { name: "Agenda" });
  await expect(agenda.getByRole("link", { name: "Planejamento" })).toBeVisible();
  await expect(menu.getByRole("region", { name: "Configurações" }).getByRole("link", { name: "Usuários" })).toBeVisible();

  await agenda.getByRole("button", { name: "Filtros", exact: true }).click();
  const filtros = page.getByRole("dialog", { name: "Filtros" });
  await expect(filtros.getByRole("button", { name: "Limpar todos os filtros" })).toBeVisible();
  await filtros.getByRole("button", { name: "Voltar ao menu" }).click();
  await expect(filtros).toBeHidden();

  await agenda.getByRole("button", { name: "Visualização" }).click();
  const visao = page.getByRole("dialog", { name: "Visualização" });
  await expect(visao.getByRole("switch", { name: "Mostrar desmarcados" })).toBeAttached();
  await expect(visao.getByText("Modo foco")).toHaveCount(0);
  // Fechar o menu fecha o painel junto.
  await page.getByRole("button", { name: "Fechar o menu" }).click();
  await expect(visao).toBeHidden();
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(agenda.getByRole("button", { name: "Filtros", exact: true })).toBeVisible();
});

test("tocar no nome do profissional mostra só ele; o ✕ volta aos outros", async ({ page }) => {
  await abrirAgenda(page);
  const nomes = page.getByRole("button", { name: /^Ver só / });
  const antes = await nomes.count();
  test.skip(antes < 2, "menos de dois profissionais com atendimento no dia");
  await nomes.first().click();
  await expect(nomes).toHaveCount(1);
  const desfazer = page.getByRole("button", { name: "Mostrar os outros profissionais" });
  await desfazer.click();
  // Os outros voltam (outros testes em paralelo podem acrescentar colunas).
  await expect.poll(() => nomes.count()).toBeGreaterThanOrEqual(antes);
});

test("pinça: abrir sobre um dia da semana vai ao dia; fechar volta à semana", async ({ page }) => {
  await abrirAgenda(page, "/agenda?semana=2026-12-07");
  const secao = page.locator('section[aria-label="2026-12-09"]');
  await secao.scrollIntoViewIfNeeded();
  // No meio do quadro (no alto da seção ficam os nomes, que são botões, fixos no topo).
  const quadro = (await page.locator("[data-altura-medida]").boundingBox())!;
  await pinca(page, 200, quadro.y + quadro.height / 2, 60, 200);
  await expect(page).toHaveURL(/dia=2026-12-09/);
  await expect(page.locator("[data-altura-medida]")).toBeAttached();

  await pinca(page, 200, 400, 220, 60);
  await expect(page).toHaveURL(/semana=2026-12-09/);
});

test("deslizar para o lado troca o dia quando a grade não rola na horizontal", async ({ page }) => {
  await abrirAgenda(page, "/agenda?dia=2026-12-08");
  // Só um profissional: a grade cabe na largura.
  const nomes = page.getByRole("button", { name: /^Ver só / });
  if ((await nomes.count()) > 0) await nomes.first().click();
  await deslizar(page, 300, 500, -150);
  await expect(page).toHaveURL(/dia=2026-12-09/);
  await expect(page.locator("[data-altura-medida]")).toBeAttached();
  await deslizar(page, 100, 500, 150);
  await expect(page).toHaveURL(/dia=2026-12-08/);
});

/** Um profissional novo com `quantos` atendimentos cruzados num dia (10:00, 10:30, 11:00...). */
async function criarSobrepostos(quantos: number, dia: string) {
  const n = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const { data: prof } = await admin.from("profissionais").insert({ nome: `Zeta Sobreposto ${n}` }).select("id").single();
  for (let i = 0; i < quantos; i++) {
    const { data: paciente } = await admin.from("pacientes").insert({ nome: `Sobre ${"ABC"[i]} ${n}` }).select("id").single();
    const inicio = new Date(new Date(`${dia}T13:00:00Z`).getTime() + i * 30 * 60000); // 10:00 em Brasília
    const { data } = await admin
      .from("atendimentos")
      .insert({ paciente_id: paciente!.id, status: "marcado", inicio: inicio.toISOString(), fim: new Date(inicio.getTime() + 75 * 60000).toISOString() })
      .select("id")
      .single();
    await admin.from("atendimento_profissionais").insert({ atendimento_id: data!.id, profissional_id: prof!.id });
  }
  // Colegas com atendimento no mesmo dia (como num dia real): as colunas ficam estreitas e
  // os cruzados viram um card só, sem depender do que já houver no banco.
  for (let k = 0; k < 3; k++) {
    const { data: colega } = await admin.from("profissionais").insert({ nome: `Zeta Colega ${n} ${k}` }).select("id").single();
    const { data: paciente } = await admin.from("pacientes").insert({ nome: `Vizinho ${k} ${n}` }).select("id").single();
    const inicio = new Date(`${dia}T13:00:00Z`);
    const { data } = await admin
      .from("atendimentos")
      .insert({ paciente_id: paciente!.id, status: "marcado", inicio: inicio.toISOString(), fim: new Date(inicio.getTime() + 45 * 60000).toISOString() })
      .select("id")
      .single();
    await admin.from("atendimento_profissionais").insert({ atendimento_id: data!.id, profissional_id: colega!.id });
  }
  return n;
}

test("atendimentos cruzados viram um card só, da janela de todos, com o selo; ao tocar, a escolha", async ({ page }) => {
  const dia = "2027-03-02";
  const n = await criarSobrepostos(2, dia);
  await abrirAgenda(page, `/agenda?dia=${dia}`);
  // Sem isolar: sozinho na tela, o profissional tem espaço para os cards lado a lado.
  await expect(page.locator(`[data-cascata][aria-label*="${n}"]`)).toHaveCount(2);
  const juntos = page.locator(`[data-cascata]:not([aria-hidden])[aria-label*="${n}"]`);
  await expect(juntos).toHaveCount(1);
  await expect(juntos).toHaveAttribute("aria-label", new RegExp(`^10:00 – 11:15 · Sobre A ${n} · .* · 2 atendimentos neste horário, 10:00 – 11:45$`));
  await expect(juntos.locator("[data-sobrepostos]")).toContainText("+1");
  await expect(juntos).toContainText("10:00 – 11:45");
  // Sem escada: o outro fica oculto, exatamente por baixo.
  const oculto = page.locator(`[data-cascata][aria-hidden][aria-label*="Sobre B ${n}"]`);
  expect(await oculto.boundingBox()).toEqual(await juntos.boundingBox());

  await juntos.click();
  const escolha = page.getByRole("dialog", { name: "Atendimentos no mesmo horário" });
  await expect(escolha.getByRole("button", { name: /Sobre/ })).toHaveCount(2);
  await escolha.getByRole("button", { name: new RegExp(`Sobre B ${n}`) }).click();
  await expect(escolha).toBeHidden();
  await expect(page.getByRole("dialog", { name: "Detalhes do atendimento" })).toContainText(`Sobre B ${n}`);
});

test("três cruzados: um card só com o selo +2", async ({ page }) => {
  const dia = "2027-03-03";
  const n = await criarSobrepostos(3, dia);
  await abrirAgenda(page, `/agenda?dia=${dia}`);
  const juntos = page.locator(`[data-cascata]:not([aria-hidden])[aria-label*="${n}"]`);
  await expect(juntos).toHaveCount(1);
  await expect(juntos.locator("[data-sobrepostos]")).toContainText("+2");
});

test.describe("computador", () => {
  test.use({ viewport: { width: 1280, height: 720 }, hasTouch: false });

  test("clicar no card que junta os do mesmo horário também abre a escolha", async ({ page }) => {
    const dia = "2027-03-04";
    const n = await criarSobrepostos(2, dia);
    await abrirAgenda(page, `/agenda?semana=${dia}&visao=lado`);
    const juntos = page.locator(`[data-cascata]:not([aria-hidden])[aria-label*="Sobre A ${n}"]`);
    test.skip((await juntos.count()) === 0, "a coluna coube lado a lado");
    await expect(juntos.locator("[data-sobrepostos]")).toContainText("+1");
    await juntos.click();
    await expect(page.getByRole("dialog", { name: "Atendimentos no mesmo horário" }).getByRole("button", { name: /Sobre/ })).toHaveCount(2);
  });
});
