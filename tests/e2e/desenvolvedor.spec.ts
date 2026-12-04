import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { diaDaSemanaAtual } from "./ajudantes";

// Perfil Desenvolvedor: "ver como" outro usuário, só leitura; o registro de atendimento vira
// proposta, que o profissional aprova (vale como dele) ou recusa, e quem propôs pode desfazer.

const env = Object.fromEntries(
  readFileSync(".env.development.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const novoCliente = (chave: string) => createClient(env.NEXT_PUBLIC_SUPABASE_URL, chave, { auth: { persistSession: false, autoRefreshToken: false } });
const admin = novoCliente(env.SUPABASE_SECRET_KEY);
const n = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const SENHA = `senha-teste-${n}`;
const logins: string[] = [];
const profissionais: string[] = [];

const texto = (t: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: t }] }] });
const conteudo = (t: string) => ({ modelo: "relatorio", topicos: [], relatorio: texto(t), observacoes: null });

async function novoLogin(rotulo: string, perfil: "adm" | "profissional" | "limitado", extra: { profissional_id?: string; desenvolvedor?: boolean } = {}) {
  const email = `dev.${rotulo}.${n}@teste.local`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: SENHA, email_confirm: true, app_metadata: { perfil }, user_metadata: { nome: `${rotulo} ${n}` } });
  if (error) throw error;
  logins.push(data.user.id);
  await admin.from("usuarios").update({ perfil, ...extra }).eq("id", data.user.id);
  const api = novoCliente(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  await api.auth.signInWithPassword({ email, password: SENHA });
  return { id: data.user.id, email, nome: `${rotulo} ${n}`, api };
}

async function cenario() {
  const { data: prof } = await admin.from("profissionais").insert({ nome: `Zeta Dev ${n}` }).select("id").single();
  profissionais.push(prof!.id);
  const { data: paciente } = await admin.from("pacientes").insert({ nome: `Paciente Dev ${n}` }).select("id").single();
  const inicio = new Date(`${diaDaSemanaAtual(1)}T09:00:00-03:00`);
  const { data: at } = await admin.from("atendimentos").insert({ paciente_id: paciente!.id, inicio: inicio.toISOString(), fim: new Date(inicio.getTime() + 45 * 60000).toISOString() }).select("id").single();
  await admin.from("atendimento_profissionais").insert({ atendimento_id: at!.id, profissional_id: prof!.id });
  return { profissionalId: prof!.id, atendimentoId: at!.id };
}

async function entrar(page: Page, email: string) {
  await page.goto("/login?manual");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(SENHA);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/agenda/);
}

test.afterAll(async () => {
  for (const id of logins) {
    await admin.from("usuarios").update({ ver_como: null }).eq("id", id);
    await admin.from("ver_como_sessoes").delete().or(`desenvolvedor_id.eq.${id},usuario_id.eq.${id}`);
  }
  if (profissionais.length) await admin.from("profissionais").update({ ativo: false }).in("id", profissionais);
});

test("no banco: ver como é só leitura; a proposta é aprovada pelo profissional e vale como dele", async () => {
  const { profissionalId, atendimentoId } = await cenario();
  const dev = await novoLogin("dev", "adm", { desenvolvedor: true });
  const prof = await novoLogin("prof", "profissional", { profissional_id: profissionalId });
  const outroAdm = await novoLogin("adm", "adm");

  // Ninguém se dá o perfil Desenvolvedor pelo sistema, nem um ADM; e só o desenvolvedor usa o "ver como".
  expect((await outroAdm.api.from("usuarios").update({ desenvolvedor: true }).eq("id", outroAdm.id)).error?.message).toContain("direto no banco");
  expect((await outroAdm.api.rpc("definir_ver_como", { p_usuario: prof.id })).error?.message).toContain("Desenvolvedor");
  // Proposta só no modo "ver como".
  expect((await dev.api.rpc("propor_registro", { p_atendimento: atendimentoId, p_conteudo: conteudo("x"), p_finalizar: true })).error).not.toBeNull();

  expect((await dev.api.rpc("definir_ver_como", { p_usuario: prof.id })).error).toBeNull();
  // Com as permissões do profissional: não lê valores nem a lista de usuários.
  const { data: vistos } = await dev.api.from("usuarios").select("id");
  expect(vistos!.map((u) => u.id).sort()).toEqual([dev.id, prof.id].sort());
  expect((await dev.api.from("planos").select("id").limit(1)).data).toEqual([]);
  // Só leitura: nada é gravado, nem com as permissões de ADM do próprio desenvolvedor.
  expect((await dev.api.from("pacientes").insert({ nome: `Não deve ${n}` })).error?.message).toContain("só leitura");
  expect((await dev.api.rpc("guardar_rascunho_registro", { p_atendimento: atendimentoId, p_conteudo: conteudo("x") })).error?.message).toContain("só leitura");

  // Proposta: enviar, desfazer (sem efeito) e enviar de novo.
  const primeira = await dev.api.rpc("propor_registro", { p_atendimento: atendimentoId, p_conteudo: conteudo("Primeira"), p_finalizar: true });
  expect(primeira.error).toBeNull();
  expect((await dev.api.rpc("desfazer_proposta", { p_id: primeira.data! })).error).toBeNull();
  const segunda = await dev.api.rpc("propor_registro", { p_atendimento: atendimentoId, p_conteudo: conteudo("Texto proposto"), p_finalizar: true });
  expect(segunda.error).toBeNull();
  expect((await admin.from("registros_atendimento").select("id").eq("atendimento_id", atendimentoId)).data).toEqual([]);
  // No "ver como" não se decide.
  expect((await dev.api.rpc("decidir_proposta", { p_id: segunda.data!, p_aprovar: true })).error?.message).toContain("ver como");

  // Sair do modo; o uso fica registrado.
  expect((await dev.api.rpc("definir_ver_como", { p_usuario: null })).error).toBeNull();
  const { data: sessoes } = await admin.from("ver_como_sessoes").select("usuario_id, fim").eq("desenvolvedor_id", dev.id);
  expect(sessoes).toHaveLength(1);
  expect(sessoes![0].usuario_id).toBe(prof.id);
  expect(sessoes![0].fim).not.toBeNull();

  // Outro ADM não decide; o profissional aprova e o registro vale como dele.
  expect((await outroAdm.api.rpc("decidir_proposta", { p_id: segunda.data!, p_aprovar: true })).error?.message).toContain("Só o profissional");
  const aprovada = await prof.api.rpc("decidir_proposta", { p_id: segunda.data!, p_aprovar: true });
  expect(aprovada.error).toBeNull();
  expect(aprovada.data).toBe(1);
  const { data: registro } = await admin.from("registros_atendimento").select("autor_id, versao, conteudo, versoes:registros_versoes(autor_id, proposta_id)").eq("atendimento_id", atendimentoId).single();
  expect(registro!.versao).toBe(1);
  expect(JSON.stringify(registro!.conteudo)).toContain("Texto proposto");
  expect(registro!.versoes[0]).toEqual({ autor_id: prof.id, proposta_id: segunda.data });
  expect((await admin.from("atendimentos").select("status").eq("id", atendimentoId).single()).data!.status).toBe("atendido");
  expect((await prof.api.rpc("decidir_proposta", { p_id: segunda.data!, p_aprovar: false })).error?.message).toContain("já decidida");
});

test.describe("sem o login padrão", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("na tela: ver como o profissional, propor o registro e o profissional aprovar", async ({ page, browser }) => {
    const { profissionalId, atendimentoId } = await cenario();
    const dev = await novoLogin("Desenvolvedora", "adm", { desenvolvedor: true });
    const prof = await novoLogin("Profissional", "profissional", { profissional_id: profissionalId });

    await entrar(page, dev.email);
    await page.getByRole("link", { name: "Ver como" }).click();
    await page.getByLabel("Buscar usuário").fill(prof.nome);
    await page.getByRole("button", { name: `Ver como ${prof.nome}` }).click();
    const faixa = page.getByRole("status", { name: "Ver como" });
    await expect(faixa).toContainText(`Vendo como ${prof.nome} (profissional)`);
    // Com a visão do profissional: sem Financeiro e sem configurações.
    await expect(page.getByRole("link", { name: "Financeiro" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Configurações" })).toHaveCount(0);

    await page.goto(`/atendimento/${atendimentoId}`);
    await expect(page.getByRole("status").filter({ hasText: "o texto não é guardado" })).toBeVisible();
    await page.getByRole("tab", { name: "Relatório" }).click();
    await page.locator(".ProseMirror").first().click();
    await page.keyboard.type("Sugestão do desenvolvedor");
    await page.getByRole("button", { name: "Propor registro" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Proposta enviada" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Atualizar proposta" })).toBeVisible();

    await faixa.getByRole("button", { name: "Sair do modo" }).click();
    await expect(page.getByRole("status", { name: "Ver como" })).toHaveCount(0);

    // O profissional vê a proposta nas notificações e aprova.
    const contexto = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const outra = await contexto.newPage();
    await entrar(outra, prof.email);
    await outra.goto("/notificacoes");
    const secao = outra.getByRole("region", { name: "Propostas de registro" });
    await expect(secao).toContainText(`por ${dev.nome}`);
    await secao.getByRole("link", { name: "Revisar" }).click();
    await expect(outra.getByText("Sugestão do desenvolvedor")).toBeVisible();
    await outra.getByRole("button", { name: "Aprovar" }).click();
    await expect(outra).toHaveURL(new RegExp(`/atendimento/${atendimentoId}$`));
    await expect(outra.getByText("Sugestão do desenvolvedor")).toBeVisible();
    await expect(outra.getByRole("region", { name: "Histórico de versões" })).toContainText("proposta do Desenvolvedor, aprovada");
    await contexto.close();
  });
});
