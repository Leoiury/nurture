// Celular: o topo da agenda em duas linhas. Em cima, a marca à esquerda e "Hoje" e
// Dia/Semana à direita; embaixo, o período com setas (de dia em dia ou de semana em
// semana) e, ao lado, os filtros ativos e os lembretes (aniversários e datas).

import Link from "next/link";
import type { ReactNode } from "react";
import { LogoHorizontal } from "@/app/marca";
import { diaDoMes, inicioDaSemana, nomeCurtoDoDia, nomeCurtoDoMes, rotuloDaSemana, somarDias } from "@/lib/agenda/tempo";

type Props = {
  modo: "dia" | "semana";
  /** O dia aberto ou um dia da semana aberta. */
  referencia: string;
  hoje: string;
  /** Visão, planejamento e paciente, mantidos nos links. */
  sufixo: string;
  /** Filtros ativos, profissional isolado e lembretes, na linha de baixo. */
  children?: ReactNode;
};

const pilula = "inline-flex h-9 min-w-9 shrink-0 items-center justify-center rounded-full px-3 text-sm";

export function CabecalhoDoCelular({ modo, referencia, hoje, sufixo, children }: Props) {
  const segunda = inicioDaSemana(referencia);
  const dia = modo === "dia";
  const link = (tipo: "dia" | "semana", data: string) => `/agenda?${tipo}=${data}${sufixo}`;
  const rotulo = dia ? `${nomeCurtoDoDia(referencia)}, ${diaDoMes(referencia)} ${nomeCurtoDoMes(referencia)}` : rotuloDaSemana(segunda);
  const ehHoje = dia ? referencia === hoje : segunda === inicioDaSemana(hoje);
  // Ao passar para o dia, abre hoje se ele estiver na semana; senão, o primeiro dia dela.
  const diaDaSemana = hoje >= segunda && hoje < somarDias(segunda, 7) ? hoje : segunda;

  return (
    <div data-cabecalho-celular className="flex shrink-0 flex-col gap-2 sm:hidden">
      <div className="flex items-center justify-between gap-3">
        <LogoHorizontal className="h-8 w-auto" />
        <div className="flex items-center gap-1.5">
          <Link
            href={dia ? link("dia", hoje) : link("semana", inicioDaSemana(hoje))}
            aria-current={ehHoje ? "date" : undefined}
            className={`${pilula} font-medium shadow-sm ring-1 ring-black/5 ${ehHoje ? "bg-accent-soft text-accent" : "bg-surface"}`}
          >
            Hoje
          </Link>
          <nav aria-label="Dia ou semana" className="flex gap-0.5 rounded-full bg-black/[0.05] p-0.5">
            {(
              [
                ["dia", "Dia", link("dia", diaDaSemana)],
                ["semana", "Semana", link("semana", segunda)],
              ] as const
            ).map(([valor, nome, href]) => (
              <Link
                key={valor}
                href={href}
                aria-current={modo === valor ? "page" : undefined}
                className={`inline-flex h-8 items-center rounded-full px-3 text-[13px] transition ${modo === valor ? "bg-surface font-semibold shadow-sm" : "text-muted"}`}
              >
                {nome}
              </Link>
            ))}
          </nav>
        </div>
      </div>

      <div className="flex min-w-0 items-center gap-1.5">
        <div className="flex min-w-0 flex-1 items-center rounded-full bg-surface shadow-sm ring-1 ring-black/5">
          <Link href={dia ? link("dia", somarDias(referencia, -1)) : link("semana", somarDias(segunda, -7))} aria-label={dia ? "Dia anterior" : "Semana anterior"} className={`${pilula} text-muted`}>
            ‹
          </Link>
          <h1 className="min-w-0 flex-1 truncate text-center text-[15px] font-semibold tracking-tight first-letter:uppercase">{rotulo}</h1>
          <Link href={dia ? link("dia", somarDias(referencia, 1)) : link("semana", somarDias(segunda, 7))} aria-label={dia ? "Próximo dia" : "Próxima semana"} className={`${pilula} text-muted`}>
            ›
          </Link>
        </div>
        {children}
      </div>
    </div>
  );
}
