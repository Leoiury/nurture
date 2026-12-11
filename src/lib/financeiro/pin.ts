import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { ehAdm } from "@/lib/auth/usuario";
import { createClient } from "@/lib/supabase/server";

/**
 * PIN do Financeiro (migration 20261211120000_pin_do_financeiro): ao acertar o PIN, o
 * código da sessão fica neste cookie (o banco guarda só o hash). Vale enquanto a pessoa
 * está na aba; ao sair, TrancaDoFinanceiro tranca de novo.
 */
export const COOKIE_DO_FINANCEIRO = "nurture-financeiro";
/** Sem segredo nenhum: só avisa a tela (fora do financeiro) que há uma sessão para trancar. */
export const AVISO_DO_FINANCEIRO = "nurture-financeiro-aberto";

/**
 * ADM com o PIN digitado nesta entrada da aba. Cada página e cada ação do financeiro
 * confere (o layout sozinho não impede a página de carregar). Uma vez por requisição.
 */
export const financeiroLiberado = cache(async (): Promise<boolean> => {
  if (!(await ehAdm())) return false;
  const sessao = (await cookies()).get(COOKIE_DO_FINANCEIRO)?.value;
  if (!sessao) return false;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("financeiro_liberado", { p_sessao: sessao });
  return !error && data === true;
});
