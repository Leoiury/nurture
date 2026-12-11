"use server";

import { randomBytes } from "node:crypto";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { formatarHora, partesNoFuso } from "@/lib/agenda/tempo";
import { RECUSA_DO_VER_COMO, ehAdm, usuarioAtual } from "@/lib/auth/usuario";
import { AVISO_DO_FINANCEIRO, COOKIE_DO_FINANCEIRO } from "@/lib/financeiro/pin";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type RespostaDoPin = { ok: true } | { ok: false; erro: string };

const PIN_VALIDO = /^[0-9]{6}$/;

/** Confere o PIN e, se certo, abre a aba (cookie com o código da sessão). */
async function liberar(pin: string): Promise<RespostaDoPin> {
  const sessao = randomBytes(32).toString("base64url");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("liberar_financeiro", { p_pin: pin, p_sessao: sessao });
  if (error) return { ok: false, erro: "Não foi possível conferir o PIN." };
  const r = data as { ok: boolean; motivo?: string; restam?: number; ate?: string };
  if (!r.ok) {
    if (r.motivo === "bloqueado" && r.ate) return { ok: false, erro: `Muitas tentativas erradas. Tente de novo depois das ${formatarHora(partesNoFuso(r.ate).minutos)}.` };
    if (r.motivo === "errado") return { ok: false, erro: r.restam === 1 ? "PIN incorreto. Resta 1 tentativa." : `PIN incorreto. Restam ${r.restam} tentativas.` };
    if (r.motivo === "sem_pin") return { ok: false, erro: "Crie o seu PIN primeiro." };
    return { ok: false, erro: "Apenas a direção tem acesso ao financeiro." };
  }
  // O banco decide a validade (30 min sem uso); o cookie só some antes, ao fechar o navegador.
  const jar = await cookies();
  const opcoes = { sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" } as const;
  jar.set(COOKIE_DO_FINANCEIRO, sessao, { ...opcoes, httpOnly: true });
  jar.set(AVISO_DO_FINANCEIRO, "1", opcoes);
  return { ok: true };
}

export async function digitarPin(pin: string): Promise<RespostaDoPin> {
  if (!(await ehAdm())) return { ok: false, erro: "Apenas a direção tem acesso ao financeiro." };
  if (!PIN_VALIDO.test(pin)) return { ok: false, erro: "O PIN tem 6 números." };
  return liberar(pin);
}

export async function criarPin(pin: string, confirmacao: string): Promise<RespostaDoPin> {
  if (!(await ehAdm())) return { ok: false, erro: "Apenas a direção tem acesso ao financeiro." };
  if (!PIN_VALIDO.test(pin)) return { ok: false, erro: "O PIN tem 6 números." };
  if (pin !== confirmacao) return { ok: false, erro: "Os dois PINs não são iguais." };
  if (/^(\d)\1{5}$/.test(pin) || "0123456789".includes(pin) || "9876543210".includes(pin)) {
    return { ok: false, erro: "Escolha um PIN menos óbvio (nada de 111111 ou 123456)." };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("criar_pin_financeiro", { p_pin: pin });
  if (error) return { ok: false, erro: /já foi criado/.test(error.message) ? "O PIN já foi criado. Recarregue a página." : "Não foi possível criar o PIN." };
  return liberar(pin);
}

/** Esqueceu o PIN: confere a senha do login e apaga o PIN, para criar outro. */
export async function esqueciPin(senha: string): Promise<RespostaDoPin> {
  const u = await usuarioAtual();
  if (!u || !(await ehAdm())) return { ok: false, erro: "Apenas a direção tem acesso ao financeiro." };
  if (u.vendoComo) return { ok: false, erro: RECUSA_DO_VER_COMO };
  if (!senha) return { ok: false, erro: "Digite a sua senha." };
  // Confere a senha num cliente à parte, sem mexer na sessão de quem está logado.
  const conferencia = createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await conferencia.auth.signInWithPassword({ email: u.email, password: senha });
  if (error) return { ok: false, erro: "Senha incorreta." };
  await conferencia.auth.signOut({ scope: "local" });
  const { error: erroAoApagar } = await createAdminClient().from("pins_financeiro").delete().eq("usuario_id", u.id);
  if (erroAoApagar) return { ok: false, erro: "Não foi possível apagar o PIN." };
  return { ok: true };
}

/** Saiu da aba: tranca (o próximo acesso pede o PIN de novo). */
export async function trancarFinanceiro(): Promise<void> {
  const jar = await cookies();
  const sessao = jar.get(COOKIE_DO_FINANCEIRO)?.value;
  if (!sessao && !jar.has(AVISO_DO_FINANCEIRO)) return;
  if (sessao) await (await createClient()).rpc("trancar_financeiro", { p_sessao: sessao });
  jar.delete(COOKIE_DO_FINANCEIRO);
  jar.delete(AVISO_DO_FINANCEIRO);
}
