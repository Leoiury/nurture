import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { usuarioAtual } from "@/lib/auth/usuario";
import { createClient } from "@/lib/supabase/server";
import { EscolhaDoUsuario, type UsuarioParaVer } from "./escolha-do-usuario";

export const metadata: Metadata = { title: "Ver como · Nurture" };

// Perfil Desenvolvedor: escolher de quem ver o sistema. Só leitura; o uso fica registrado.
export default async function VerComoPage() {
  const eu = await usuarioAtual();
  if (!eu?.desenvolvedor) notFound();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("usuarios")
    .select("id, nome, email, usuario, perfil, foto, profissional_id, profissional:profissionais(foto)")
    .eq("ativo", true)
    .eq("desenvolvedor", false)
    .order("nome");
  if (error) throw new Error("Não foi possível carregar os usuários.");
  const usuarios: UsuarioParaVer[] = data.map((u) => ({
    id: u.id,
    nome: u.nome,
    login: u.usuario ?? u.email,
    perfil: u.perfil,
    foto: u.profissional_id ? { tipo: "profissionais", id: u.profissional_id, caminho: u.profissional?.foto ?? null } : { tipo: "usuarios", id: u.id, caminho: u.foto },
  }));

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6 sm:px-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Ver como</h1>
        <p className="text-sm text-muted">
          Veja o sistema exatamente como outro usuário vê, para entender um problema. É só leitura: nada pode ser alterado nesse modo, a não ser o registro de
          atendimento, que vai como proposta para o profissional aprovar. O uso fica registrado no seu nome.
        </p>
      </header>
      <EscolhaDoUsuario usuarios={usuarios} />
    </div>
  );
}
