import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { expect, type Locator, type Page } from "@playwright/test";

const env = Object.fromEntries(
  readFileSync(".env.development.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

/**
 * Exclui (logicamente) os atendimentos que execuções anteriores do mesmo teste deixaram:
 * caem no mesmo horário e, sem espaço lado a lado, se juntam num card só, escondendo o novo.
 */
async function excluirSobras(nome: string) {
  const prefixo = nome.replace(/\s*\d+$/, "");
  if (prefixo === nome || prefixo.length < 5) return;
  const { data: pacientes } = await admin.from("pacientes").select("id").like("nome", `${prefixo} %`);
  const ids = (pacientes ?? []).map((p) => p.id);
  for (let i = 0; i < ids.length; i += 100) {
    await admin
      .from("atendimentos")
      .update({ excluido_em: new Date().toISOString(), motivo_exclusao: "sobra de teste" })
      .is("excluido_em", null)
      .in("paciente_id", ids.slice(i, i + 100));
  }
}

/** Dia da semana atual (0 = segunda … 4 = sexta) no fuso da clínica, como AAAA-MM-DD. */
export function diaDaSemanaAtual(indice: number): string {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const d = new Date(`${hoje}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + indice);
  return d.toISOString().slice(0, 10);
}

export const painelNovo = (page: Page) => page.getByRole("dialog", { name: "Novo atendimento" });
export const painelDetalhes = (page: Page) => page.getByRole("dialog", { name: "Detalhes do atendimento" });
// O paciente vem logo depois do horário ("09:00 – 09:45 · Nome · ..."): o texto de
// divergência de outro card pode citar o mesmo nome, mas não nessa posição.
export const cardDoPaciente = (page: Page, nome: string) => page.locator(`section button[aria-label*=" · ${nome} · "]`);

export async function abrirAgenda(page: Page) {
  await page.goto("/agenda");
  await expect(page.locator("section").first()).toBeVisible();
  await expect(page.locator("[data-altura-medida]")).toBeAttached();
}

export async function abrirPainelNovo(page: Page) {
  await abrirAgenda(page);
  await page.getByRole("button", { name: "Novo atendimento" }).click();
  await expect(painelNovo(page).getByLabel("Paciente")).toBeVisible();
}

export async function cadastrarPacienteNovo(page: Page, nome: string) {
  await painelNovo(page).getByRole("button", { name: "+ Novo" }).click();
  const cadastro = painelNovo(page).getByRole("group", { name: "Novo paciente" });
  await cadastro.getByLabel("Nome do paciente").fill(nome);
  await cadastro.getByLabel("Plano do paciente").selectOption({ label: "Unimed" });
  await cadastro.getByRole("button", { name: "Cadastrar" }).click();
  await expect(cadastro).toBeHidden();
  await expect(painelNovo(page).getByLabel("Paciente")).toHaveValue(nome);
}

/**
 * Cria, pela tela, um atendimento com um paciente novo (nome único) na semana atual.
 * Com `sessoes`, cria uma série semanal.
 */
export async function criarAtendimento(page: Page, opcoes: { nome: string; dia: number; hora: string; profissional?: number; sessoes?: number }) {
  await excluirSobras(opcoes.nome);
  await abrirPainelNovo(page);
  await cadastrarPacienteNovo(page, opcoes.nome);
  await painelNovo(page).getByLabel("Profissionais").selectOption({ index: opcoes.profissional ?? 1 });
  await painelNovo(page).getByLabel("Data").fill(diaDaSemanaAtual(opcoes.dia));
  await painelNovo(page).getByLabel("Início").fill(opcoes.hora);
  if (opcoes.sessoes) {
    await painelNovo(page).getByText("Repetir", { exact: true }).click();
    await painelNovo(page).getByRole("radio", { name: "Toda semana" }).click();
    await painelNovo(page).getByLabel("Número de sessões").fill(String(opcoes.sessoes));
    await painelNovo(page).getByRole("button", { name: `Salvar ${opcoes.sessoes} atendimentos` }).click();
  } else {
    await painelNovo(page).getByRole("button", { name: "Salvar", exact: true }).click();
  }
  await expect(painelNovo(page)).toBeHidden();
  await expect(cardDoPaciente(page, opcoes.nome)).toHaveCount(1);
}

/**
 * Clica no card do paciente e, se ele estiver em cascata (a escolha entre os do mesmo
 * horário abre antes), escolhe o dele.
 */
export async function clicarNoCard(page: Page, nome: string) {
  // Aciona o card diretamente: no banco local, execuções anteriores deixam
  // atendimentos de teste no mesmo horário, e outro card pode ficar por cima
  // (em cascata, como deve). O clique continua passando pelo onClick real.
  await cardDoPaciente(page, nome).first().dispatchEvent("click");
  const escolha = page.getByRole("dialog", { name: "Atendimentos no mesmo horário" });
  await expect(escolha.or(painelDetalhes(page))).toBeVisible();
  if (await escolha.isVisible()) await escolha.getByRole("button", { name: new RegExp(nome) }).click();
}

/** Abre o painel de detalhes do atendimento do paciente. */
export async function abrirAtendimento(page: Page, nome: string) {
  await clicarNoCard(page, nome);
  await expect(painelDetalhes(page).getByRole("heading", { name: nome })).toBeVisible();
}

/**
 * Um ponto livre (sem card) na primeira coluna da agenda e o horário que ele marca.
 * Usa a prévia que aparece com Shift pressionado; solta o Shift no fim.
 */
export async function horarioLivre(page: Page): Promise<{ x: number; y: number; hora: string }> {
  const coluna = page.locator("section").first().locator("[data-coluna]").first();
  // A agenda abre rolada até hoje: o primeiro dia da semana pode estar fora da tela.
  await coluna.scrollIntoViewIfNeeded();
  const caixa = (await coluna.boundingBox())!;
  const x = caixa.x + caixa.width / 2;
  const alturaDaTela = page.viewportSize()!.height;
  await page.keyboard.down("Shift");
  try {
    // Só a parte visível da coluna (fora da tela não há o que clicar).
    for (let y = Math.max(caixa.y, 0) + 4; y < Math.min(caixa.y + caixa.height, alturaDaTela); y += 12) {
      const livre = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest("button") === null, { x, y });
      if (!livre) continue;
      await page.mouse.move(x, y);
      const previa = coluna.getByText(/^\+ \d\d:\d\d$/);
      if (await previa.isVisible()) return { x, y, hora: (await previa.innerText()).slice(2) };
    }
  } finally {
    await page.keyboard.up("Shift");
  }
  throw new Error("Nenhum horário livre na primeira coluna.");
}

/** Simula um toque (dedo) no ponto: pointerdown, espera `segurarMs` e solta (com o clique, se curto). */
export async function tocar(page: Page, x: number, y: number, segurarMs: number, moverPara?: { x: number; y: number }, seletor?: string) {
  await page.evaluate(
    async ({ x, y, segurarMs, moverPara, seletor }) => {
      // Com seletor, toca aquele elemento (outro card pode estar por cima no mesmo ponto).
      const alvo = (seletor ? document.querySelector(seletor) : document.elementFromPoint(x, y))!;
      const base = { bubbles: true, cancelable: true, pointerType: "touch", pointerId: 7, isPrimary: true };
      alvo.dispatchEvent(new PointerEvent("pointerdown", { ...base, clientX: x, clientY: y }));
      await new Promise((r) => setTimeout(r, segurarMs));
      const fim = moverPara ?? { x, y };
      if (moverPara) {
        for (let i = 1; i <= 5; i++) {
          const px = x + ((fim.x - x) * i) / 5;
          const py = y + ((fim.y - y) * i) / 5;
          alvo.dispatchEvent(new PointerEvent("pointermove", { ...base, clientX: px, clientY: py }));
          await new Promise((r) => setTimeout(r, 20));
        }
      }
      alvo.dispatchEvent(new PointerEvent("pointerup", { ...base, clientX: fim.x, clientY: fim.y }));
      // O navegador só dispara o clique se o dedo não deslizou.
      if (!moverPara) alvo.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: x, clientY: y }));
    },
    { x, y, segurarMs, moverPara, seletor },
  );
}

/** Liga ou desliga um interruptor do menu (checkbox oculto, sr-only): clica no próprio
 *  elemento, porque em telas baixas ele fica fora da área visível do menu. */
export async function alternar(interruptor: Locator, ligado: boolean) {
  await interruptor.evaluate((el: HTMLInputElement, valor) => el.checked !== valor && el.click(), ligado);
  if (ligado) await expect(interruptor).toBeChecked();
  else await expect(interruptor).not.toBeChecked();
}

/** PIN do financeiro dos logins ADM locais (criado por scripts/ambiente-local.mjs). */
export const PIN_LOCAL = "135790";

/** Abre uma tela do financeiro, digitando o PIN se ele for pedido (a cada entrada na aba). */
export async function irAoFinanceiro(page: Page, url: string) {
  await page.goto(url);
  const pin = page.getByLabel("PIN", { exact: true });
  if (await pin.isVisible()) {
    await pin.fill(PIN_LOCAL);
    await expect(page.getByRole("region", { name: "PIN do financeiro" })).toBeHidden({ timeout: 15000 });
  }
}
