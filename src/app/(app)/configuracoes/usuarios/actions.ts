"use server";

// Usuários (ADM e recepção; a recepção só cuida de quem não é ADM): criar login com senha provisória, mudar perfil/vínculo,
// desativar (bloqueia o login), gerar nova senha provisória e convidar profissionais.

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { novoToken } from "@/lib/auth/convite";
import type { TipoDeLink } from "@/lib/auth/mensagem-do-link";
import { RECUSA_DO_VER_COMO, usuarioAtual, type Perfil } from "@/lib/auth/usuario";
import { createAdminClient } from "@/lib/supabase/admin";

type Falha = { ok: false; erro: string };

export type NovoUsuario = { nome: string; email: string; perfil: Perfil; profissionalId: string | null };
export type EdicaoDeUsuario = { id: string; nome: string; perfil: Perfil; profissionalId: string | null; ativo: boolean };

/** 12 caracteres fáceis de digitar (sem 0/O, 1/l/I). */
function senhaProvisoria(): string {
  const letras = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return Array.from(randomBytes(12), (b) => letras[b % letras.length]).join("");
}

const PERFIS: Perfil[] = ["adm", "limitado", "profissional"];
/** Login bloqueado enquanto o usuário estiver inativo (~100 anos). */
const BLOQUEIO = "876000h";

/**
 * ADM faz tudo. A recepção cuida dos logins de profissional e de recepção, nunca de ADM
 * (senão chegaria ao financeiro por esse caminho). Devolve o motivo da recusa, ou null.
 * A conferência é aqui: estas ações usam a chave de serviço, que passa por cima do RLS.
 */
async function recusa(opcoes: { perfilNovo?: Perfil | null; alvoId?: string | null } = {}): Promise<string | null> {
  const eu = await usuarioAtual();
  if (eu?.vendoComo) return RECUSA_DO_VER_COMO;
  if (!eu?.ativo || (eu.perfil !== "adm" && eu.perfil !== "limitado")) return "Apenas a recepção e os administradores cuidam dos usuários.";
  if (eu.perfil === "adm") return null;
  if (opcoes.perfilNovo === "adm") return "Só um administrador cria ou promove administradores.";
  if (opcoes.alvoId) {
    const { data } = await createAdminClient().from("usuarios").select("perfil").eq("id", opcoes.alvoId).maybeSingle();
    if (!data || data.perfil === "adm") return "Só um administrador altera outro administrador.";
  }
  return null;
}

function revalidar() {
  revalidatePath("/configuracoes/usuarios");
  revalidatePath("/profissionais/[id]", "page");
}

export async function criarUsuario(u: NovoUsuario): Promise<{ ok: true; email: string; senha: string } | Falha> {
  const motivo = await recusa({ perfilNovo: u.perfil });
  if (motivo) return { ok: false, erro: motivo };
  const nome = u.nome.trim().replace(/\s+/g, " ");
  const email = u.email.trim().toLowerCase();
  if (nome.length < 3) return { ok: false, erro: "Informe o nome." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, erro: "E-mail inválido." };
  if (!PERFIS.includes(u.perfil)) return { ok: false, erro: "Perfil inválido." };
  if (u.perfil === "profissional" && !u.profissionalId) return { ok: false, erro: "Escolha o profissional vinculado a este login." };

  const admin = createAdminClient();
  const senha = senhaProvisoria();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: senha,
    email_confirm: true,
    user_metadata: { nome },
    app_metadata: { perfil: u.perfil },
  });
  if (error) return { ok: false, erro: /already|registered|exists/i.test(error.message) ? "Já existe um usuário com esse e-mail." : "Não foi possível criar o login." };

  // A linha em usuarios nasce pelo gatilho do login; aqui completa perfil e vínculo.
  const { error: erroPerfil } = await admin
    .from("usuarios")
    .update({ nome, perfil: u.perfil, profissional_id: u.profissionalId || null })
    .eq("id", data.user.id);
  if (erroPerfil) return { ok: false, erro: "O login foi criado, mas não foi possível gravar o perfil." };

  revalidar();
  return { ok: true, email, senha };
}

export async function atualizarUsuario(u: EdicaoDeUsuario): Promise<{ ok: true } | Falha> {
  const motivo = await recusa({ perfilNovo: u.perfil, alvoId: u.id });
  if (motivo) return { ok: false, erro: motivo };
  const nome = u.nome.trim().replace(/\s+/g, " ");
  if (nome.length < 3) return { ok: false, erro: "Informe o nome." };
  if (!PERFIS.includes(u.perfil)) return { ok: false, erro: "Perfil inválido." };
  if (u.perfil === "profissional" && !u.profissionalId) return { ok: false, erro: "Escolha o profissional vinculado a este login." };

  const eu = await usuarioAtual();
  if (u.id === eu?.id && eu.perfil === "adm" && (u.perfil !== "adm" || !u.ativo)) return { ok: false, erro: "Você não pode tirar o seu próprio acesso de administrador." };
  if (u.id === eu?.id && eu.perfil !== "adm" && (u.perfil !== eu.perfil || !u.ativo)) return { ok: false, erro: "Você não pode mudar o seu próprio perfil nem se desativar." };

  const admin = createAdminClient();
  // Sempre fica ao menos um ADM ativo.
  if (u.perfil !== "adm" || !u.ativo) {
    const { data: adms } = await admin.from("usuarios").select("id").eq("perfil", "adm").eq("ativo", true);
    if ((adms ?? []).every((a) => a.id === u.id)) return { ok: false, erro: "É preciso manter ao menos um administrador ativo." };
  }

  const { error } = await admin.from("usuarios").update({ nome, perfil: u.perfil, profissional_id: u.profissionalId || null, ativo: u.ativo }).eq("id", u.id);
  if (error) return { ok: false, erro: "Não foi possível salvar." };
  // Inativo: o login fica bloqueado (as sessões abertas caem ao renovar o token).
  const { error: erroLogin } = await admin.auth.admin.updateUserById(u.id, { ban_duration: u.ativo ? "none" : BLOQUEIO, app_metadata: { perfil: u.perfil } });
  if (erroLogin) return { ok: false, erro: "Salvo, mas não foi possível atualizar o bloqueio do login." };

  revalidar();
  return { ok: true };
}

export async function gerarNovaSenha(id: string): Promise<{ ok: true; senha: string } | Falha> {
  const motivo = await recusa({ alvoId: id });
  if (motivo) return { ok: false, erro: motivo };
  const senha = senhaProvisoria();
  const { error } = await createAdminClient().auth.admin.updateUserById(id, { password: senha });
  if (error) return { ok: false, erro: "Não foi possível gerar a senha." };
  return { ok: true, senha };
}

/** Link de acesso do profissional. Sem login, cria um do tipo escolhido; com login, só redefine a
    senha: quem decide é o servidor, nunca um segundo login por uma tela desatualizada. Gerar outro
    invalida o anterior. */
export async function gerarConvite(profissionalId: string, perfil: Perfil = "profissional"): Promise<{ ok: true; tipo: TipoDeLink; token: string; expiraEm: string } | Falha> {
  const eu = await usuarioAtual();
  const motivo = await recusa({ perfilNovo: perfil });
  if (motivo) return { ok: false, erro: motivo };
  if (!PERFIS.includes(perfil)) return { ok: false, erro: "Tipo de login inválido." };

  const admin = createAdminClient();
  const { data: profissional } = await admin.from("profissionais").select("ativo").eq("id", profissionalId).maybeSingle();
  if (!profissional?.ativo) return { ok: false, erro: "Este profissional está inativo." };
  const { data: logins, error: erroLogins } = await admin.from("usuarios").select("id, perfil").eq("profissional_id", profissionalId).eq("ativo", true);
  if (erroLogins) return { ok: false, erro: "Não foi possível gerar o link." };
  if (logins.length > 1) return { ok: false, erro: "Este profissional tem mais de um login vinculado. Deixe só um em Configurações › Usuários." };
  const login = logins[0];
  // Link de nova senha para um login de ADM: só outro ADM gera.
  if (login && login.perfil === "adm" && eu?.perfil !== "adm") return { ok: false, erro: "Só um administrador gera o link de um login de administrador." };
  const tipo: TipoDeLink = login ? "senha" : "login";

  const { error: erroAnterior } = await admin.from("convites").update({ revogado_em: new Date().toISOString() }).eq("profissional_id", profissionalId).is("usado_em", null).is("revogado_em", null);
  if (erroAnterior) return { ok: false, erro: "Não foi possível gerar o link." };
  const { token, hash, expiraEm } = novoToken(tipo);
  const { error } = await admin.from("convites").insert({
    profissional_id: profissionalId,
    token_hash: hash,
    expira_em: expiraEm,
    criado_por: eu?.id,
    tipo,
    perfil: login ? null : perfil,
    usuario_id: login?.id ?? null,
  });
  if (error) return { ok: false, erro: "Não foi possível gerar o link." };

  revalidar();
  return { ok: true, tipo, token, expiraEm };
}

export async function cancelarConvite(id: string): Promise<{ ok: true } | Falha> {
  const motivo = await recusa();
  if (motivo) return { ok: false, erro: motivo };
  const eu = await usuarioAtual();
  if (eu?.perfil !== "adm") {
    const { data: convite } = await createAdminClient().from("convites").select("perfil, usuario:usuarios(perfil)").eq("id", id).maybeSingle();
    if (!convite || convite.perfil === "adm" || convite.usuario?.perfil === "adm") return { ok: false, erro: "Só um administrador cancela o link de um administrador." };
  }
  const { error } = await createAdminClient().from("convites").update({ revogado_em: new Date().toISOString() }).eq("id", id).is("usado_em", null);
  if (error) return { ok: false, erro: "Não foi possível cancelar o link." };
  revalidar();
  return { ok: true };
}
