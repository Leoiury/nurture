"use client";

// Alteração temporária da escala na agenda: na coluna do profissional, os horários fora
// da escala do período ficam hachurados, com o motivo no topo. Os atendimentos continuam
// visíveis e clicáveis (nada muda sozinho).

import { createContext, useContext } from "react";
import { foraDosIntervalos, type Intervalo } from "@/lib/agenda/escala";
import { posicaoY, type Segmento } from "@/lib/agenda/layout";

/** Por coluna "dia|profissional": o motivo e os intervalos de trabalho do dia (vazio: não atende). */
export type TemporariasDaGrade = Record<string, { motivo: string; intervalos: Intervalo[] }>;

const Contexto = createContext<TemporariasDaGrade>({});
export const ProvedorDeTemporarias = Contexto.Provider;

export function FundoDaTemporaria({ chave, segmentos, px }: { chave: string; segmentos: Segmento[]; px: number }) {
  const temporaria = useContext(Contexto)[chave];
  if (!temporaria || segmentos.length === 0) return null;
  const fora = foraDosIntervalos(segmentos[0].inicio, segmentos.at(-1)!.fim, temporaria.intervalos);
  return (
    <>
      {fora.map((f) => (
        <div
          key={f.inicio}
          aria-hidden
          className="pointer-events-none absolute inset-x-0 z-0"
          style={{
            top: posicaoY(f.inicio, segmentos, px),
            height: posicaoY(f.fim, segmentos, px) - posicaoY(f.inicio, segmentos, px),
            backgroundImage: "repeating-linear-gradient(135deg, rgba(100,116,139,0.10) 0 6px, transparent 6px 14px)",
          }}
        />
      ))}
      <span
        data-escala-temporaria={chave}
        title={`${temporaria.motivo}: ${temporaria.intervalos.length ? "escala alterada neste período" : "não atende neste período"}`}
        className="pointer-events-none absolute top-0.5 left-1/2 z-[1] max-w-[95%] -translate-x-1/2 truncate rounded-full bg-slate-200/90 px-1.5 text-[10px] font-medium text-slate-700"
      >
        {temporaria.motivo}
      </span>
    </>
  );
}
