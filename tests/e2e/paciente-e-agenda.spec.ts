import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { abrirAtendimento, alternar, criarAtendimento, painelDetalhes, painelNovo } from "./ajudantes";

// Atalhos para o paciente: nome no painel da agenda, marcar atendimento e gerar guia pela
// página do paciente, devolutivas na página e "Limpar todos os filtros" no menu da agenda.

const env = Object.fromEntries(
  readFileSync(".env.development.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

test("o nome do paciente no painel leva à página dele, que marca atendimento e gera guia", async ({ page }) => {
  const nome = `Paciente Atalhos ${Date.now()}`;
  await criarAtendimento(page, { nome, dia: 2, hora: "12:15" });
  await abrirAtendimento(page, nome);
  await painelDetalhes(page).getByRole("link", { name: new RegExp(`^${nome}`) }).click();
  await expect(page).toHaveURL(/\/pacientes\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(nome);

  // Marcar atendimento: o painel abre com o paciente escolhido.
  await page.getByRole("button", { name: "Marcar atendimento" }).click();
  await expect(painelNovo(page).getByLabel("Paciente")).toHaveValue(nome);
  await page.keyboard.press("Escape");
  await expect(painelNovo(page)).toHaveCount(0);

  // Gerar guia pelo menu: a seção de guias aparece com o formulário aberto.
  await page.getByRole("button", { name: "Mais ações do paciente" }).click();
  await page.getByRole("menuitem", { name: "Gerar guia" }).click();
  await expect(page).toHaveURL(/guia=nova/);
  const guias = page.getByRole("region", { name: "Guias" });
  await expect(guias.getByRole("region", { name: "Gerar guia" })).toBeVisible();
  await expect(guias.getByRole("button", { name: "Voltar" })).toBeVisible();
});

test("a página do paciente mostra as devolutivas: marcadas e anteriores", async ({ page }) => {
  const { data: tipo } = await admin.from("tipos_atendimento").select("id").eq("devolutiva", true).limit(1).single();
  const { data: prof } = await admin.from("profissionais").select("id, nome").eq("ativo", true).order("nome").limit(1).single();
  const { data: paciente } = await admin.from("pacientes").insert({ nome: `Paciente Devolutivas ${Date.now()}` }).select("id").single();
  for (const [dias, status] of [
    [-10, "atendido"],
    [5, "marcado"],
  ] as const) {
    const inicio = new Date(Date.now() + dias * 86_400_000);
    inicio.setUTCHours(13, 0, 0, 0);
    const { data: a } = await admin
      .from("atendimentos")
      .insert({ paciente_id: paciente!.id, tipo_id: tipo!.id, status, inicio: inicio.toISOString(), fim: new Date(inicio.getTime() + 45 * 60000).toISOString() })
      .select("id")
      .single();
    await admin.from("atendimento_profissionais").insert({ atendimento_id: a!.id, profissional_id: prof!.id });
  }

  await page.goto(`/pacientes/${paciente!.id}`);
  const secao = page.getByRole("region", { name: "Devolutivas" });
  await expect(secao.getByRole("list", { name: "Devolutivas marcadas" })).toContainText("Marcado");
  await expect(secao.getByRole("list", { name: "Devolutivas anteriores" })).toContainText("Atendido");
  await expect(secao).toContainText(prof!.nome);
  await secao.getByRole("button", { name: "Marcar devolutiva" }).click();
  await expect(painelNovo(page).getByLabel("Tipo")).toHaveValue(tipo!.id);
});

test("limpar todos os filtros: os avançados e os profissionais escondidos", async ({ page }) => {
  await page.goto("/agenda");
  await page.getByRole("button", { name: "Filtros" }).first().click();
  const menu = page.getByRole("dialog", { name: "Filtros da agenda" });
  const limparTudo = menu.getByRole("button", { name: "Limpar todos os filtros" });

  const daniel = menu.getByRole("switch", { name: "Mostrar Daniel Rocha" });
  await alternar(daniel, false);
  await menu.getByRole("button", { name: /Filtros avançados/ }).click();
  await menu.getByRole("checkbox", { name: "Atendido" }).check();
  await expect(page.getByRole("status", { name: "Filtros ativos" })).toContainText("1 filtro ativo");

  await limparTudo.click();
  await expect(daniel).toBeChecked();
  await expect(menu.getByRole("checkbox", { name: "Atendido" })).not.toBeChecked();
  await expect(page.getByRole("status", { name: "Filtros ativos" })).toHaveCount(0);
  await expect(limparTudo).toBeDisabled();
});

test("mostrar desmarcados fica lembrado ao recarregar (ADM e recepção)", async ({ page }) => {
  await page.goto("/agenda");
  const interruptor = async () => {
    const menu = page.getByRole("dialog", { name: "Filtros da agenda" });
    if (!(await menu.isVisible())) await page.getByRole("button", { name: "Filtros" }).first().click();
    return menu.getByRole("switch", { name: "Mostrar desmarcados" });
  };
  // Logo depois de abrir, a página pode ainda não responder ao clique: tenta até responder.
  await expect(async () => alternar(await interruptor(), true)).toPass();
  await page.reload();
  await expect(await interruptor()).toBeChecked();
  await expect(async () => alternar(await interruptor(), false)).toPass();
  await page.reload();
  await expect(await interruptor()).not.toBeChecked();
});
