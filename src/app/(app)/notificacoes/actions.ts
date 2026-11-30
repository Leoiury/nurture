"use server";

import { revalidatePath } from "next/cache";
import { usuarioAtual } from "@/lib/auth/usuario";
import { createClient } from "@/lib/supabase/server";

/** Marca avisos como lidos pelo usuário logado. */
export async function marcarComoLidas(ids: string[]): Promise<{ ok: true } | { ok: false; erro: string }> {
  if (ids.length === 0) return { ok: true };
  const eu = await usuarioAtual();
  if (!eu) return { ok: false, erro: "Entre de novo." };
  const supabase = await createClient();
  const { error } = await supabase.from("notificacoes_lidas").upsert(
    ids.map((id) => ({ notificacao_id: id, usuario_id: eu.id })),
    { onConflict: "notificacao_id,usuario_id", ignoreDuplicates: true },
  );
  if (error) return { ok: false, erro: "Não foi possível marcar como lida." };
  revalidatePath("/notificacoes");
  return { ok: true };
}

/** Tipo de atendimento "Devolutiva", para marcar a partir de uma pendência. */
export async function tipoDevolutiva(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("tipos_atendimento").select("id").eq("devolutiva", true).eq("ativo", true).order("nome").limit(1).maybeSingle();
  return data?.id ?? null;
}

/**
 * Conflito com a agenda antiga: "ambos" (os dois vêm nesse horário) ou qual atendimento
 * fica ("importado" ou "app"); o outro é excluído.
 */
export async function resolverConflito(importadoId: string, appId: string, manter: "ambos" | "importado" | "app"): Promise<{ ok: true } | { ok: false; erro: string }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("resolver_conflito_da_agenda_antiga", { p_importado: importadoId, p_app: appId, p_manter: manter });
  if (error) return { ok: false, erro: error.code === "P0001" ? error.message : "Não foi possível salvar." };
  revalidatePath("/notificacoes");
  revalidatePath("/agenda");
  return { ok: true };
}
