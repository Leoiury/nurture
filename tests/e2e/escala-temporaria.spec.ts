import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { painelNovo } from "./ajudantes";

// Alteração temporária da escala (recesso por profissional): férias num período, com os
// atendimentos já marcados listados para revisar (nada muda sozinho), a coluna hachurada
// na agenda e o aviso ao marcar.

const env = Object.fromEntries(
  readFileSync(".env.development.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

function segundaDaqui(semanas: number): string {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const d = new Date(`${hoje}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + semanas * 7);
  return d.toISOString().slice(0, 10);
}
const somarDias = (dia: string, dias: number) => new Date(new Date(`${dia}T12:00:00Z`).getTime() + dias * 86_400_000).toISOString().slice(0, 10);
const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

test("férias de um profissional: lista os marcados, hachura a coluna e avisa ao marcar", async ({ page }) => {
  const n = Date.now();
  const segunda = segundaDaqui(30);
  const { data: prof } = await admin.from("profissionais").insert({ nome: `Zeta Férias ${n}` }).select("id").single();
  const { data: paciente } = await admin.from("pacientes").insert({ nome: `Paciente Férias ${n}` }).select("id, nome").single();
  const inicio = new Date(`${somarDias(segunda, 2)}T10:00:00-03:00`);
  const { data: a } = await admin
    .from("atendimentos")
    .insert({ paciente_id: paciente!.id, inicio: inicio.toISOString(), fim: new Date(inicio.getTime() + 45 * 60000).toISOString() })
    .select("id")
    .single();
  await admin.from("atendimento_profissionais").insert({ atendimento_id: a!.id, profissional_id: prof!.id });

  try {
    await page.goto(`/profissionais/${prof!.id}`);
    const secao = page.getByRole("region", { name: "Alterações temporárias da escala" });
    await secao.getByRole("button", { name: "+ Nova alteração" }).click();
    const painel = page.getByRole("dialog", { name: "Alteração temporária da escala" });
    await painel.getByLabel("De", { exact: true }).fill(segunda);
    await painel.getByLabel("Até", { exact: true }).fill(somarDias(segunda, 4));
    await expect(painel.getByLabel("Motivo")).toHaveValue("Férias");
    await expect(painel.getByRole("radio", { name: "Não atende (férias, licença)" })).toBeChecked();
    await painel.getByRole("button", { name: "Salvar alteração" }).click();

    // O atendimento já marcado aparece para revisar; ele não muda.
    await expect(painel.getByRole("status")).toHaveText("Alteração salva.");
    await expect(painel).toContainText("1 atendimento já marcado fica fora da nova escala");
    await expect(painel).toContainText(paciente!.nome);
    await painel.getByRole("button", { name: "Entendi" }).click();
    const item = secao.getByRole("listitem", { name: `Férias, ${br(segunda)} a ${br(somarDias(segunda, 4))}` });
    await expect(item).toContainText("Sem atendimentos no período");
    await expect(item.getByRole("note", { name: "Atendimentos fora da escala" })).toContainText(paciente!.nome);
    const { data: intacto } = await admin.from("atendimentos").select("status, excluido_em").eq("id", a!.id).single();
    expect(intacto).toEqual({ status: "marcado", excluido_em: null });

    // Sobreposição no mesmo período é recusada.
    await secao.getByRole("button", { name: "+ Nova alteração" }).click();
    await painel.getByLabel("De", { exact: true }).fill(somarDias(segunda, 3));
    await painel.getByLabel("Até", { exact: true }).fill(somarDias(segunda, 8));
    await painel.getByRole("button", { name: "Salvar alteração" }).click();
    await expect(painel.getByRole("alert")).toContainText("Já existe uma alteração da escala desse profissional nesse período");
    await painel.getByRole("button", { name: "Cancelar" }).click();

    // Na agenda: a coluna do dia traz o motivo.
    await page.goto(`/agenda?dia=${somarDias(segunda, 2)}`);
    await expect(page.locator(`[data-escala-temporaria="${somarDias(segunda, 2)}|${prof!.id}"]`)).toHaveText("Férias");

    // Ao marcar com ele no período: aviso, sem bloquear.
    await page.getByRole("button", { name: "Novo atendimento" }).click();
    const form = painelNovo(page);
    await form.getByLabel("Profissionais").selectOption({ label: `Zeta Férias ${n}` });
    await form.getByLabel("Data", { exact: true }).fill(somarDias(segunda, 1));
    await expect(form.getByRole("note", { name: "Escala alterada" })).toContainText("Férias");
    await expect(form.getByRole("note", { name: "Escala alterada" })).toContainText("não atende");
  } finally {
    await admin.from("escalas_temporarias").delete().eq("profissional_id", prof!.id);
    await admin.from("profissionais").update({ ativo: false }).eq("id", prof!.id);
  }
});
