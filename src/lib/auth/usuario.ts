import "server-only";
import { cache } from "react";
import type { Database } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";

export type Perfil = Database["public"]["Enums"]["perfil_usuario"];

export type UsuarioAtual = {
  id: string;
  email: string;
  usuario: string | null;
  nome: string;
  perfil: Perfil;
  ativo: boolean;
  profissionalId: string | null;
  /** Cores escolhidas para o calendário do profissional (ver coresDoStatus). */
  coresStatus: unknown;
};

/** O usuário logado e seu perfil (tabela usuarios). Uma consulta por requisição. */
export const usuarioAtual = cache(async (): Promise<UsuarioAtual | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims.sub;
  if (!id) return null;
  const { data: u } = await supabase.from("usuarios").select("id, email, usuario, nome, perfil, ativo, profissional_id, cores_status").eq("id", id).maybeSingle();
  if (!u) {
    // Login sem linha em usuarios (não deveria acontecer): acesso limitado.
    return { id, email: String(data.claims.email ?? ""), usuario: null, nome: String(data.claims.email ?? ""), perfil: "limitado", ativo: true, profissionalId: null, coresStatus: null };
  }
  return { id: u.id, email: u.email, usuario: u.usuario, nome: u.nome, perfil: u.perfil, ativo: u.ativo, profissionalId: u.profissional_id, coresStatus: u.cores_status };
});

export async function ehAdm(): Promise<boolean> {
  const u = await usuarioAtual();
  return !!u && u.ativo && u.perfil === "adm";
}

/**
 * Sem valores: profissional e recepção. Leem pelas views sem valor e alteram a agenda
 * pelas funções que tiram o valor do plano no banco. Só o ADM vê valores.
 */
export async function semValores(): Promise<boolean> {
  const u = await usuarioAtual();
  return u?.perfil !== "adm";
}

/** Gestão da clínica: ADM e recepção (perfil limitado). Tudo do ADM, menos o financeiro. */
export async function ehGestao(): Promise<boolean> {
  const u = await usuarioAtual();
  return !!u && u.ativo && (u.perfil === "adm" || u.perfil === "limitado");
}

/** Conteúdo clínico (anamneses e registros): profissionais e ADMs; a recepção não. */
export async function podeVerClinico(): Promise<boolean> {
  const u = await usuarioAtual();
  return !!u && u.ativo && (u.perfil === "adm" || u.perfil === "profissional");
}

/** Perfil profissional: nunca lê valores (o banco também bloqueia). ADM que atende não conta. */
export async function ehProfissional(): Promise<boolean> {
  const u = await usuarioAtual();
  return u?.perfil === "profissional";
}
