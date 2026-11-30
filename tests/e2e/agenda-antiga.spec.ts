import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

// Conflitos com a agenda antiga (importado × marcado no app, mesmo profissional e horário):
// o profissional recebe o pedido de ajuda ao abrir o app e confirma quem vem.

const env = Object.fromEntries(
  readFileSync(".env.development.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const n = Date.now();
const SENHA = `senha-teste-${n}`;
let login: string | null = null;
let profissionalId: string | null = null;

test.afterAll(async () => {
  if (login) await admin.auth.admin.deleteUser(login);
  if (profissionalId) await admin.from("profissionais").update({ ativo: false }).eq("id", profissionalId);
});

test("o profissional confirma quem vem nos horários com dois pacientes", async ({ browser, page }) => {
  const { data: prof } = await admin.from("profissionais").insert({ nome: `Zeta Agenda Antiga ${n}` }).select("id, nome").single();
  profissionalId = prof!.id;
  const email = `agenda.antiga.${n}@teste.local`;
  const { data: criado, error } = await admin.auth.admin.createUser({ email, password: SENHA, email_confirm: true, app_metadata: { perfil: "profissional" }, user_metadata: { nome: "Login Antiga" } });
  if (error) throw error;
  login = criado.user.id;
  await admin.from("usuarios").update({ perfil: "profissional", profissional_id: prof!.id, nome: "Login Antiga" }).eq("id", login);

  const paciente = async (rotulo: string) => (await admin.from("pacientes").insert({ nome: `Paciente Antiga ${rotulo} ${n}` }).select("id, nome").single()).data!;
  const [velho, novo, grupoA, grupoB] = [await paciente("Velho"), await paciente("Novo"), await paciente("GrupoA"), await paciente("GrupoB")];
  let legado = Number(String(n).slice(-8));
  async function atendimento(pacienteId: string, dias: number, importado: boolean) {
    const inicio = new Date(Date.now() + dias * 86_400_000);
    inicio.setUTCHours(13, 0, 0, 0);
    const { data } = await admin
      .from("atendimentos")
      .insert({ paciente_id: pacienteId, id_legado: importado ? legado++ : null, inicio: inicio.toISOString(), fim: new Date(inicio.getTime() + 45 * 60000).toISOString() })
      .select("id")
      .single();
    await admin.from("atendimento_profissionais").insert({ atendimento_id: data!.id, profissional_id: prof!.id });
    return data!.id as string;
  }
  // Futuro: o paciente da agenda antiga deu lugar a um novo. Passado: atendimento em dupla.
  const importadoFuturo = await atendimento(velho.id, 4, true);
  const doAppFuturo = await atendimento(novo.id, 4, false);
  await atendimento(grupoA.id, -3, true);
  await atendimento(grupoB.id, -3, false);

  const contexto = await browser.newContext({ storageState: { cookies: [], origins: [] }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
  const dele = await contexto.newPage();
  await dele.goto("/login?manual");
  await dele.getByLabel("E-mail").fill(email);
  await dele.getByLabel("Senha").fill(SENHA);
  await dele.getByRole("button", { name: "Entrar" }).click();
  await expect(dele).toHaveURL(/\/agenda/);

  // O pedido de ajuda, ao abrir o app; "Agora não" adia até amanhã.
  const pedido = dele.getByRole("dialog", { name: "Pedido de ajuda" });
  await expect(pedido).toContainText("Ei, consegue me dar uma ajudinha?");
  await expect(pedido).toContainText("São 2 casos");
  await expect(pedido).toContainText("Equipe de desenvolvimento");
  await pedido.getByRole("button", { name: "Agora não" }).click();
  await expect(pedido).toHaveCount(0);
  await dele.reload();
  await expect(dele.getByRole("link", { name: /Notificações/ })).toBeVisible();
  await expect(pedido).toHaveCount(0);

  // Na lista: só os dele, separados entre futuros e passados.
  await dele.goto("/notificacoes#agenda-antiga");
  const secao = dele.getByRole("region", { name: "Agenda antiga" });
  const futuro = secao.getByRole("listitem", { name: `Conflito: ${velho.nome} e ${novo.nome}` });
  const passado = secao.getByRole("listitem", { name: `Conflito: ${grupoA.nome} e ${grupoB.nome}` });
  await expect(secao.getByRole("listitem", { name: /^Conflito:/ })).toHaveCount(2);

  // Só o novo vem: o da agenda antiga é excluído, e a equipe recebe o aviso.
  // Um cartão por atendimento, com nome, horário e origem; nada marcado, nada a confirmar.
  await expect(futuro.locator("[data-lado=importado]")).toContainText("Da agenda antiga");
  await expect(futuro.locator("[data-lado=app]")).toContainText("Marcado no app");
  await expect(futuro.getByRole("button", { name: "Confirmar" })).toBeDisabled();
  await futuro.getByRole("checkbox", { name: `${novo.nome} vem (marcado no app)` }).check();
  await futuro.getByRole("button", { name: "Confirmar" }).click();
  await expect(futuro).toHaveCount(0);
  const { data: saiu } = await admin.from("atendimentos").select("excluido_em, motivo_exclusao").eq("id", importadoFuturo).single();
  expect(saiu!.excluido_em).not.toBeNull();
  expect(saiu!.motivo_exclusao).toBe(`Conflito com a agenda antiga: neste horário vem ${novo.nome}`);
  expect((await admin.from("atendimentos").select("excluido_em").eq("id", doAppFuturo).single()).data!.excluido_em).toBeNull();
  expect((await admin.from("notificacoes").select("id").contains("atendimentos", JSON.stringify([{ id: importadoFuturo }]))).data).toHaveLength(1);

  // Atendimento em dupla: os dois ficam, e o par sai da lista.
  await passado.getByRole("checkbox", { name: `${grupoA.nome} vem (da agenda antiga)` }).check();
  await passado.getByRole("checkbox", { name: `${grupoB.nome} vem (marcado no app)` }).check();
  await expect(passado).toContainText("Os dois ficam na agenda");
  await passado.getByRole("button", { name: "Confirmar" }).click();
  await expect(secao).toHaveCount(0);

  // A recepção e o ADM veem os de todos (este já resolvido não aparece).
  await page.goto("/notificacoes");
  await expect(page.getByRole("listitem", { name: `Conflito: ${velho.nome} e ${novo.nome}` })).toHaveCount(0);
  await contexto.close();
});
