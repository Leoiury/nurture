import type { Metadata } from "next";
import { usuarioAtual } from "@/lib/auth/usuario";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { Convites, type ProfissionalSemLogin } from "./convites";
import { ListaDeUsuarios, type UsuarioDaLista } from "./lista-de-usuarios";

export const metadata: Metadata = { title: "Usuários · Nurture" };

export default async function UsuariosPage() {
  const supabase = await createClient();
  const [usuarios, profissionais, eu, convites] = await Promise.all([
    supabase.from("usuarios").select("id, nome, email, usuario, perfil, ativo, profissional_id, foto, profissional:profissionais(foto)").order("ativo", { ascending: false }).order("nome"),
    supabase.from("profissionais").select("id, nome").eq("ativo", true).order("nome"),
    usuarioAtual(),
    supabase.from("convites").select("id, profissional_id, expira_em").is("usado_em", null).is("revogado_em", null).gt("expira_em", new Date().toISOString()),
  ]);
  if (usuarios.error || profissionais.error || convites.error) throw new Error("Não foi possível carregar os usuários.");

  // Último acesso vem do login (Supabase Auth).
  const ultimoAcesso = new Map<string, string | null>();
  try {
    const { data } = await createAdminClient().auth.admin.listUsers({ perPage: 1000 });
    for (const u of data.users) ultimoAcesso.set(u.id, u.last_sign_in_at ?? null);
  } catch {
    // Sem a secret key no servidor: a lista funciona, sem o último acesso.
  }

  const lista: UsuarioDaLista[] = usuarios.data.map((u) => ({
    id: u.id,
    nome: u.nome,
    email: u.email,
    usuario: u.usuario,
    perfil: u.perfil,
    ativo: u.ativo,
    profissionalId: u.profissional_id,
    ultimoAcesso: ultimoAcesso.get(u.id) ?? null,
    // Quem é profissional aparece com a foto do cadastro de profissional.
    foto: u.profissional_id ? { tipo: "profissionais", id: u.profissional_id, caminho: u.profissional?.foto ?? null } : { tipo: "usuarios", id: u.id, caminho: u.foto },
  }));

  // Uso do "ver como" (perfil Desenvolvedor): a direção consulta aqui.
  const sessoes =
    eu?.perfil === "adm"
      ? ((
          await supabase
            .from("ver_como_sessoes")
            .select("id, inicio, fim, desenvolvedor:usuarios!desenvolvedor_id(nome), usuario:usuarios!usuario_id(nome)")
            .order("inicio", { ascending: false })
            .limit(30)
        ).data ?? [])
      : [];
  const quando = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

  const comLogin = new Set(usuarios.data.filter((u) => u.ativo).map((u) => u.profissional_id));
  const semLogin: ProfissionalSemLogin[] = profissionais.data
    .filter((p) => !comLogin.has(p.id))
    .map((p) => {
      const convite = convites.data.find((c) => c.profissional_id === p.id);
      return { ...p, convite: convite ? { id: convite.id, expiraEm: convite.expira_em } : null };
    });

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">
        <strong className="font-medium text-foreground">Administrador</strong>: acesso a tudo, inclusive configurações, planejamento, importação e
        usuários. <strong className="font-medium text-foreground">Recepção</strong>: tudo do administrador, menos o financeiro; não vê
        valores e não cria nem altera administradores.
      </p>
      <Convites profissionais={semLogin} />
      <ListaDeUsuarios usuarios={lista} profissionais={profissionais.data} euId={eu?.id ?? ""} podeAdm={eu?.perfil === "adm"} />
      {sessoes.length > 0 && (
        <section aria-label="Uso do ver como" className="flex flex-col gap-2 rounded-2xl bg-surface p-4 text-sm ring-1 ring-black/5">
          <h2 className="font-semibold">Uso do “ver como”</h2>
          <p className="text-xs text-muted">Quando o Desenvolvedor viu o sistema como outro usuário (só leitura). As 30 mais recentes.</p>
          <ul className="flex flex-col gap-1">
            {sessoes.map((s) => (
              <li key={s.id} className="flex flex-wrap justify-between gap-2">
                <span>
                  {s.desenvolvedor.nome} como <strong className="font-medium">{s.usuario.nome}</strong>
                </span>
                <span className="text-muted tabular-nums">
                  {quando.format(new Date(s.inicio))} – {s.fim ? quando.format(new Date(s.fim)) : "agora"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
