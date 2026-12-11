"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

// soAdm: a importação da agenda antiga fica só com o ADM. Planos: a recepção vê sem valores.
export const ABAS = [
  { href: "/configuracoes/planos", rotulo: "Planos" },
  { href: "/configuracoes/tipos", rotulo: "Tipos de atendimento" },
  { href: "/configuracoes/feriados", rotulo: "Feriados e recessos" },
  { href: "/configuracoes/datas", rotulo: "Datas comemorativas" },
  { href: "/configuracoes/importar", rotulo: "Importar agenda", soAdm: true },
  { href: "/configuracoes/usuarios", rotulo: "Usuários" },
] as const;

export function AbasDeConfiguracao({ adm }: { adm: boolean }) {
  const caminho = usePathname();
  // No celular as abas viram uma faixa que rola para o lado: a atual fica à vista.
  const abaAtual = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    // Rola só a faixa (scrollIntoView rolaria também a página), e só quando ela transborda.
    const aba = abaAtual.current;
    const faixa = aba?.parentElement;
    if (!aba || !faixa || faixa.scrollWidth <= faixa.clientWidth) return;
    faixa.scrollLeft = aba.offsetLeft - faixa.offsetLeft - (faixa.clientWidth - aba.offsetWidth) / 2;
  }, [caminho]);
  return (
    <nav aria-label="Seções de configuração" className="flex max-w-full gap-0.5 self-start rounded-2xl bg-black/[0.04] p-1 max-sm:overflow-x-auto max-sm:rounded-full sm:flex-wrap">
      {ABAS.filter((a) => adm || !("soAdm" in a)).map((a) => {
        const ativa = caminho.startsWith(a.href);
        return (
          <Link
            key={a.href}
            ref={ativa ? abaAtual : undefined}
            href={a.href}
            aria-current={ativa ? "page" : undefined}
            className={`shrink-0 rounded-full px-4 py-1.5 text-sm whitespace-nowrap transition ${ativa ? "bg-surface font-medium shadow-sm" : "text-muted hover:text-foreground"}`}
          >
            {a.rotulo}
          </Link>
        );
      })}
    </nav>
  );
}
