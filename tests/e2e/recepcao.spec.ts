import { readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { painelDetalhes, painelNovo } from "./ajudantes";

// Recepção (perfil limitado): tudo do ADM menos o financeiro. Não vê valores (nem pela
// API), marca e altera atendimentos de qualquer profissional com o valor vindo do plano,
// e cuida dos logins de quem não é ADM.

const env = Object.fromEntries(
  readFileSync(".env.development.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const novoCliente = (chave: string) => createClient(env.NEXT_PUBLIC_SUPABASE_URL, chave, { auth: { persistSession: false, autoRefreshToken: false } });
const admin = novoCliente(env.SUPABASE_SECRET_KEY);

const n = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const email = `recepcao.${n}@teste.local`;
const senha = `senha-teste-${n}`;
let usuarioId: string;
let api: SupabaseClient;
let prof: string;
let plano: { id: string; nome: string; valor_padrao: number };
let paciente: { id: string; nome: string };

function segundaDaqui(semanas: number): string {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const d = new Date(`${hoje}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + semanas * 7);
  return d.toISOString().slice(0, 10);
}
const instante = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-03:00`).toISOString();

async function entrar(browser: Browser): Promise<Page> {
  const contexto = await browser.newContext({ storageState: { cookies: [], origins: [] }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
  const page = await contexto.newPage();
  await page.goto("/login?manual");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(senha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/agenda/);
  return page;
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const criado = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true, app_metadata: { perfil: "limitado" }, user_metadata: { nome: "Recepção Teste" } });
  if (criado.error) throw criado.error;
  usuarioId = criado.data.user.id;
  await admin.from("usuarios").update({ perfil: "limitado", nome: `Recepção ${n}` }).eq("id", usuarioId);
  prof = (await admin.from("profissionais").insert({ nome: `Zeta Recepção ${n}` }).select("id").single()).data!.id;
  plano = (await admin.from("planos").select("id, nome, valor_padrao").not("valor_padrao", "is", null).eq("ativo", true).limit(1).single()).data as typeof plano;
  paciente = (await admin.from("pacientes").insert({ nome: `Paciente Recepção ${n}`, plano_id: plano.id }).select("id, nome").single()).data!;
  api = novoCliente(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  const login = await api.auth.signInWithPassword({ email, password: senha });
  if (login.error) throw login.error;
});

test.afterAll(async () => {
  if (usuarioId) await admin.auth.admin.deleteUser(usuarioId);
  await admin.from("profissionais").update({ ativo: false }).eq("id", prof);
});

test("pela API: valores fora do alcance; a agenda funciona pelas funções sem valor", async () => {
  const dia = segundaDaqui(40);
  // Tabela com valores: nada. Views sem valor: funcionam.
  const { data: direto } = await api.from("atendimentos").select("id, valor").limit(5);
  expect(direto).toEqual([]);
  const { data: planos } = await api.from("planos").select("id, valor_padrao").limit(5);
  expect(planos).toEqual([]);
  const { data: pelaView, error } = await api.from("atendimentos_equipe").select("id").limit(1);
  expect(error).toBeNull();
  expect(pelaView!.length).toBe(1);

  // Marca para qualquer profissional (sem participar), e o valor vem do plano.
  const criado = await api.rpc("profissional_criar_atendimentos", {
    p_paciente_id: paciente.id,
    p_profissionais: [prof],
    p_inicios: [instante(dia, "08:00")],
    p_duracao_min: 45,
    p_plano_id: plano.id,
  });
  expect(criado.error).toBeNull();
  const id = criado.data[0] as string;
  expect(Number((await admin.from("atendimentos").select("valor").eq("id", id).single()).data!.valor)).toBe(Number(plano.valor_padrao));

  // Altera status, move de horário e de profissional, exclui: sem aviso para a equipe.
  expect((await api.rpc("profissional_alterar_status", { p_id: id, p_status: "confirmado" })).error).toBeNull();
  const outro = (await admin.from("profissionais").insert({ nome: `Zeta Recepção Outro ${n}` }).select("id").single()).data!.id;
  const movimento = await api.rpc("profissional_mover_atendimento", { p_id: id, p_inicio: instante(dia, "09:00"), p_de_profissional: prof, p_para_profissional: outro });
  expect(movimento.error).toBeNull();
  const { data: movido } = await admin.from("atendimentos").select("inicio, ap:atendimento_profissionais(profissional_id)").eq("id", id).single();
  expect(new Date(movido!.inicio).toISOString()).toBe(instante(dia, "09:00"));
  expect(movido!.ap.map((p: { profissional_id: string }) => p.profissional_id)).toEqual([outro]);
  expect((await api.rpc("profissional_excluir_atendimentos", { p_id: id, p_alcance: "este", p_motivo: "teste" })).error).toBeNull();
  const { count } = await admin.from("notificacoes").select("id", { count: "exact", head: true }).contains("atendimentos", JSON.stringify([{ id }]));
  expect(count).toBe(0);
  await admin.from("profissionais").update({ ativo: false }).eq("id", outro);

  // Ajuste de valores no planejamento: só o ADM.
  const valores = await api.rpc("aplicar_planejamento", {
    p_operacoes: [{ chave: "x", tipo: "valores_paciente", args: { p_paciente: paciente.id, p_area: null, p_tipo: null, p_valor: 1, p_escopo: "futuros", p_ignorar: null } }],
  });
  expect(valores.error?.message).toContain("só a direção");
});

test("na tela: marca sem ver o valor, vê o plano, e o painel não mostra valores", async ({ browser }) => {
  const dia = segundaDaqui(41);
  const page = await entrar(browser);
  await page.goto(`/agenda?dia=${dia}`);
  await page.getByRole("button", { name: "Novo atendimento" }).click();
  const form = painelNovo(page);
  await form.getByRole("textbox", { name: "Paciente", exact: true }).fill(paciente.nome);
  await form.getByRole("option", { name: new RegExp(paciente.nome) }).first().click();
  await form.getByLabel("Profissionais").selectOption({ label: `Zeta Recepção ${n}` });
  await expect(form.getByLabel("Plano", { exact: true })).toBeVisible();
  await expect(form.getByLabel("Valor (R$)")).toHaveCount(0);
  await form.getByLabel("Data", { exact: true }).fill(dia);
  await form.getByLabel("Início", { exact: true }).fill("10:00");
  await form.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(form).toBeHidden();

  const { data: criado } = await admin
    .from("atendimentos")
    .select("id, valor, plano_id")
    .eq("paciente_id", paciente.id)
    .is("excluido_em", null)
    .gte("inicio", instante(dia, "00:00"))
    .single();
  expect(criado!.plano_id).toBe(plano.id);
  expect(Number(criado!.valor)).toBe(Number(plano.valor_padrao));

  await page.locator(`button[data-atendimento="${criado!.id}"]`).click();
  const painel = painelDetalhes(page);
  await expect(painel.getByText("Plano", { exact: true })).toBeVisible();
  await expect(painel.getByText("Valor", { exact: true })).toHaveCount(0);
  await page.context().close();
});

test("planos: vê sem valores e marca só se exige guia", async ({ browser }) => {
  const page = await entrar(browser);
  await page.goto("/configuracoes/planos");
  const lista = page.getByRole("list", { name: "Planos" });
  await expect(lista.getByRole("button").filter({ hasText: plano.nome }).first()).toBeVisible();
  await expect(lista.getByText("R$")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "+ Novo plano" })).toHaveCount(0);

  const antes = (await admin.from("planos").select("exige_guia").eq("id", plano.id).single()).data!.exige_guia;
  try {
    await lista.getByRole("button").filter({ hasText: plano.nome }).first().click();
    const painel = page.getByRole("dialog", { name: "Editar plano" });
    await expect(painel.getByLabel(/Valor/)).toHaveCount(0);
    await expect(painel.getByLabel("Nome")).toHaveCount(0);
    await painel.getByRole("checkbox", { name: /Exige guia/ }).setChecked(!antes);
    await painel.getByRole("button", { name: "Salvar" }).click();
    await expect(painel).toBeHidden();
    expect((await admin.from("planos").select("exige_guia").eq("id", plano.id).single()).data!.exige_guia).toBe(!antes);
  } finally {
    await admin.from("planos").update({ exige_guia: antes }).eq("id", plano.id);
  }
  // Mudar outra coisa do plano pela API: não.
  await api.from("planos").update({ valor_padrao: 1 }).eq("id", plano.id);
  expect(Number((await admin.from("planos").select("valor_padrao").eq("id", plano.id).single()).data!.valor_padrao)).toBe(Number(plano.valor_padrao));
  await page.context().close();
});

test("configurações e usuários: sem importação; não mexe em administradores", async ({ browser }) => {
  const page = await entrar(browser);
  await page.goto("/configuracoes");
  await expect(page).toHaveURL(/\/configuracoes\/tipos/);
  const abas = page.getByRole("navigation", { name: "Seções de configuração" });
  await expect(abas.getByRole("link", { name: "Usuários" })).toBeVisible();
  await expect(abas.getByRole("link", { name: "Planos" })).toBeVisible();
  await expect(abas.getByRole("link", { name: "Importar agenda" })).toHaveCount(0);

  await page.goto("/configuracoes/usuarios");
  const lista = page.getByRole("list", { name: "Usuários" });
  // A linha de um ADM não abre para edição.
  const linhasDeAdm = lista.getByRole("button").filter({ hasText: "Administrador" });
  await expect(linhasDeAdm.first()).toBeVisible();
  for (const linha of await linhasDeAdm.all()) await expect(linha).toBeDisabled();
  await expect(lista.getByRole("button").filter({ hasText: /^\S{1,2}Recepção \d/ }).first()).toBeEnabled();
  await page.getByRole("button", { name: "+ Novo usuário" }).click();
  const novo = page.getByRole("dialog", { name: "Novo usuário" });
  await expect(novo.getByRole("radio", { name: /^Administrador/ })).toHaveCount(0);
  await expect(novo.getByRole("radio", { name: /^Recepção/ })).toBeVisible();
  await page.context().close();
});
