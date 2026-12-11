"use client";

// Menu do celular: botões em grade, cada um com ícone e nome, para guiar a pessoa (no
// lugar de uma lista longa). Os ícones são traços simples de 20 px.

import Link from "next/link";
import type { ReactNode } from "react";

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}

export const ICONES = {
  agenda: (
    <Svg>
      <rect x="3" y="4.5" width="14" height="12.5" rx="2" />
      <path d="M3 8.5h14M7 2.5v3.5M13 2.5v3.5" />
      <path d="M6.5 11.5h1.5M9.25 11.5h1.5M12 11.5h1.5M6.5 14h1.5M9.25 14h1.5" />
    </Svg>
  ),
  pacientes: (
    <Svg>
      <circle cx="7.5" cy="7" r="2.75" />
      <path d="M2.5 16c.6-2.6 2.6-4.2 5-4.2s4.4 1.6 5 4.2" />
      <circle cx="14" cy="7.75" r="2.1" />
      <path d="M13.5 11.9c1.9.1 3.3 1.4 3.9 3.6" />
    </Svg>
  ),
  profissionais: (
    <Svg>
      <rect x="3.5" y="3" width="13" height="14" rx="2" />
      <circle cx="10" cy="8.25" r="2.25" />
      <path d="M6.5 14c.6-1.7 1.9-2.7 3.5-2.7s2.9 1 3.5 2.7" />
    </Svg>
  ),
  notificacoes: (
    <Svg>
      <path d="M5 13.5V9a5 5 0 0 1 10 0v4.5l1.3 1.5H3.7L5 13.5Z" />
      <path d="M8.3 17a1.8 1.8 0 0 0 3.4 0" />
    </Svg>
  ),
  financeiro: (
    <Svg>
      <circle cx="10" cy="10" r="7" />
      <path d="M12.4 7.4c-.4-.8-1.3-1.2-2.4-1.2-1.4 0-2.4.7-2.4 1.8 0 2.6 5 1.3 5 3.9 0 1.1-1.1 1.9-2.6 1.9-1.2 0-2.1-.5-2.5-1.3M10 5v1.2M10 13.8V15" />
    </Svg>
  ),
  conta: (
    <Svg>
      <circle cx="10" cy="7" r="3" />
      <path d="M4 17c.8-3 3.1-4.7 6-4.7s5.2 1.7 6 4.7" />
    </Svg>
  ),
  periodo: (
    <Svg>
      <rect x="3" y="4.5" width="14" height="12.5" rx="2" />
      <path d="M3 8.5h14M7 2.5v3.5M13 2.5v3.5M8 12.75h4M10.5 11l1.75 1.75L10.5 14.5" />
    </Svg>
  ),
  filtros: (
    <Svg>
      <path d="M3 4h14l-5.5 6.5V16l-3-1.5v-4L3 4Z" />
    </Svg>
  ),
  visualizacao: (
    <Svg>
      <path d="M1.75 10S4.75 4.5 10 4.5 18.25 10 18.25 10 15.25 15.5 10 15.5 1.75 10 1.75 10Z" />
      <circle cx="10" cy="10" r="2.5" />
    </Svg>
  ),
  legenda: (
    <Svg>
      <circle cx="5" cy="5.5" r="1.5" />
      <circle cx="5" cy="10" r="1.5" />
      <circle cx="5" cy="14.5" r="1.5" />
      <path d="M9 5.5h8M9 10h8M9 14.5h8" />
    </Svg>
  ),
  planejamento: (
    <Svg>
      <path d="M3.5 16.5 4 13.5l9-9a1.75 1.75 0 0 1 2.5 2.5l-9 9-3 .5ZM11.75 5.75l2.5 2.5" />
    </Svg>
  ),
  meuCalendario: (
    <Svg>
      <rect x="3" y="4.5" width="14" height="12.5" rx="2" />
      <path d="M3 8.5h14M7 2.5v3.5M13 2.5v3.5" />
      <circle cx="10" cy="12" r="1.6" />
      <path d="M7.25 16.5c.5-1.2 1.5-1.9 2.75-1.9s2.25.7 2.75 1.9" />
    </Svg>
  ),
  planos: (
    <Svg>
      <path d="M3 10.5V4a1 1 0 0 1 1-1h6.5L17 9.5 10.5 16 3 10.5Z" />
      <circle cx="7" cy="7" r="1.25" />
    </Svg>
  ),
  tipos: (
    <Svg>
      <rect x="3" y="3" width="6" height="6" rx="1.5" />
      <rect x="11" y="3" width="6" height="6" rx="1.5" />
      <rect x="3" y="11" width="6" height="6" rx="1.5" />
      <path d="M11 14h6M14 11v6" />
    </Svg>
  ),
  feriados: (
    <Svg>
      <rect x="3" y="4.5" width="14" height="12.5" rx="2" />
      <path d="M3 8.5h14M7 2.5v3.5M13 2.5v3.5M8 11l4 4M12 11l-4 4" />
    </Svg>
  ),
  datas: (
    <Svg>
      <path d="m10 2.75 2.1 4.4 4.8.6-3.5 3.3.9 4.75L10 13.5l-4.3 2.3.9-4.75-3.5-3.3 4.8-.6L10 2.75Z" />
    </Svg>
  ),
  importar: (
    <Svg>
      <path d="M10 3v9.5M6.25 9 10 12.75 13.75 9M3.5 14.5V16a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-1.5" />
    </Svg>
  ),
  usuarios: (
    <Svg>
      <circle cx="7" cy="12.5" r="3.5" />
      <path d="M9.5 10 16 3.5M13.5 6l2 2M12 7.5l1.5 1.5" />
    </Svg>
  ),
  verComo: (
    <Svg>
      <path d="M2.5 7.5c0-1.5 1-2.5 2.5-2.5h10c1.5 0 2.5 1 2.5 2.5 0 3-1.75 5-4 5-1.5 0-2.25-1-3.5-1s-2 1-3.5 1c-2.25 0-4-2-4-5Z" />
    </Svg>
  ),
} as const;

type BlocoProps = {
  icone: ReactNode;
  rotulo: string;
  /** Selo no canto (ex.: quantas notificações, quantos filtros). */
  selo?: ReactNode;
  ativo?: boolean;
} & ({ href: string; aoTocar?: never } | { aoTocar: () => void; href?: never });

/** Botão quadrado da grade: ícone em cima, nome embaixo. */
export function BlocoDoMenu({ icone, rotulo, selo, ativo = false, href, aoTocar }: BlocoProps) {
  const classe = `relative flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-2xl px-1 py-3 text-center text-[13px] leading-tight transition active:scale-95 ${
    ativo ? "bg-accent-soft font-semibold text-accent" : "bg-black/[0.035] font-medium text-foreground hover:bg-black/[0.06]"
  }`;
  const conteudo = (
    <>
      <span className={ativo ? "text-accent" : "text-accent/80"}>{icone}</span>
      {rotulo}
      {selo !== undefined && selo !== null && selo !== false && (
        <span className="absolute top-1.5 right-1.5 min-w-5 rounded-full bg-amber-100 px-1.5 text-[11px] leading-5 font-semibold text-amber-900 tabular-nums">{selo}</span>
      )}
    </>
  );
  return href ? (
    <Link href={href} aria-current={ativo ? "page" : undefined} className={classe}>
      {conteudo}
    </Link>
  ) : (
    <button type="button" onClick={aoTocar} className={classe}>
      {conteudo}
    </button>
  );
}

/** Grade de blocos com título pequeno acima. */
export function GradeDoMenu({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="flex flex-col gap-2">
      <h2 className="px-1 text-xs font-semibold tracking-wide text-muted uppercase">{titulo}</h2>
      <div className="grid grid-cols-3 gap-2">{children}</div>
    </section>
  );
}
