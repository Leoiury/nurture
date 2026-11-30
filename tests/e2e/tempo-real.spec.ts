import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { cardDoPaciente, diaDaSemanaAtual } from "./ajudantes";

// Agenda em tempo real: uma mudança feita em outra tela aparece sem recarregar a página,
// e não interrompe quem está com um painel aberto.

const env = Object.fromEntries(
  readFileSync(".env.development.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

test("atendimento criado em outra tela aparece sozinho", async ({ page }) => {
  const n = Date.now();
  const dia = diaDaSemanaAtual(2);
  const { data: prof } = await admin.from("profissionais").select("id").eq("nome", "Ana Beatriz Costa").single();
  const { data: paciente } = await admin.from("pacientes").insert({ nome: `Paciente Tempo Real ${n}` }).select("id, nome").single();

  await page.goto(`/agenda?dia=${dia}`);
  await expect(page.locator("[data-altura-medida]")).toBeAttached();
  // Espera o canal conectar (a página marca quando o Realtime confirma a inscrição).
  await expect(page.locator("[data-tempo-real]")).toBeAttached();

  const inicio = new Date(`${dia}T07:15:00-03:00`);
  const { data: a } = await admin
    .from("atendimentos")
    .insert({ paciente_id: paciente!.id, inicio: inicio.toISOString(), fim: new Date(inicio.getTime() + 30 * 60000).toISOString() })
    .select("id")
    .single();
  await admin.from("atendimento_profissionais").insert({ atendimento_id: a!.id, profissional_id: prof!.id });

  await expect(cardDoPaciente(page, paciente!.nome)).toHaveCount(1, { timeout: 15_000 });
  await admin.from("atendimentos").update({ excluido_em: new Date().toISOString(), motivo_exclusao: "teste" }).eq("id", a!.id);
  await expect(cardDoPaciente(page, paciente!.nome)).toHaveCount(0, { timeout: 15_000 });
});
