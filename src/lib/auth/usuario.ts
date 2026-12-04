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
  /** Perfil Desenvolvedor (um ADM que pode "ver como" outro usuário). */
  desenvolvedor: boolean;
  /**
   * "Ver como": os dados acima são os do usuário visto, e aqui fica quem está logado de
   * verdade. Só leitura (o banco recusa qualquer escrita, menos as propostas de registro).
   */
  vendoComo: { id: string; nome: string } | null;
};

/** O usuário logado e seu perfil (tabela usuarios). Uma consulta por requisição. */
export const usuarioAtual = cache(async (): Promise<UsuarioAtual | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims.sub;
  if (!id) return null;
  const campos = "id, email, usuario, nome, perfil, ativo, profissional_id, cores_status, desenvolvedor, ver_como";
  const { data: u } = await supabase.from("usuarios").select(campos).eq("id", id).maybeSingle();
  if (!u) {
    // Login sem linha em usuarios (não deveria acontecer): acesso limitado.
    const email = String(data.claims.email ?? "");
    return { id, email, usuario: null, nome: email, perfil: "limitado", ativo: true, profissionalId: null, coresStatus: null, desenvolvedor: false, vendoComo: null };
  }
  // "Ver como": a tela segue o usuário visto (o banco faz o mesmo com as permissões).
  const visto = u.desenvolvedor && u.ativo && u.ver_como ? (await supabase.from("usuarios").select(campos).eq("id", u.ver_como).maybeSingle()).data : null;
  const efetivo = visto ?? u;
  return {
    id: efetivo.id,
    email: efetivo.email,
    usuario: efetivo.usuario,
    nome: efetivo.nome,
    perfil: efetivo.perfil,
    ativo: efetivo.ativo,
    profissionalId: efetivo.profissional_id,
    coresStatus: efetivo.cores_status,
    desenvolvedor: u.desenvolvedor && !visto,
    vendoComo: visto ? { id: u.id, nome: u.nome } : null,
  };
});

/** Para as ações que usam a chave de serviço (passa por cima do banco): no "ver como", nada muda. */
export const RECUSA_DO_VER_COMO = 'Modo "ver como": só leitura. Saia do modo para alterar.';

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
