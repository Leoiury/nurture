"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITENS = [
  { href: "/agenda", rotulo: "Agenda" },
  { href: "/pacientes", rotulo: "Pacientes" },
  { href: "/profissionais", rotulo: "Profissionais" },
  // Pendências (guias, devolutivas) e avisos de exclusões.
  { href: "/notificacoes", rotulo: "Notificações" },
];

const ITENS_PROFISSIONAL = [
  { href: "/agenda", rotulo: "Agenda" },
  { href: "/pacientes", rotulo: "Pacientes" },
  // Guias perto do fim e devolutivas dos pacientes dele.
  { href: "/notificacoes", rotulo: "Notificações" },
  // Anamnese, tópicos do atendimento e cores: ficam na conta dele.
  { href: "/conta", rotulo: "Minha conta" },
];

// Financeiro: só a direção.
const ITENS_ADM = [{ href: "/financeiro", rotulo: "Financeiro" }];

export type Perfil = "adm" | "limitado" | "profissional";

/** Itens do menu principal de cada perfil (também no menu do celular). */
export function itensDoMenu(perfil: Perfil) {
  return perfil === "profissional" ? ITENS_PROFISSIONAL : perfil === "adm" ? [...ITENS, ...ITENS_ADM] : ITENS;
}

export function NavPrincipal({ perfil, pendentes = 0 }: { perfil: Perfil; pendentes?: number }) {
  const caminho = usePathname();
  return (
    // No celular, se não couber, só o menu rola (não a página).
    <nav className="flex min-w-0 gap-3 overflow-x-auto text-sm whitespace-nowrap sm:gap-4">
      {itensDoMenu(perfil).map((i) => {
        const ativo = caminho === i.href || caminho.startsWith(`${i.href}/`);
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={ativo ? "page" : undefined}
            className={`inline-flex items-center gap-1.5 ${ativo ? "font-medium text-accent" : "text-muted hover:text-foreground"}`}
          >
            {i.rotulo}
            {i.href === "/notificacoes" && pendentes > 0 && (
              <span aria-label={`${pendentes} novas`} className="rounded-full bg-amber-100 px-1.5 text-xs font-medium text-amber-900 tabular-nums">
                {pendentes}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
