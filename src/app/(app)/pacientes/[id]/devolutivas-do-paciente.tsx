"use client";

// Devolutivas do paciente: a pendência (pela mesma regra das notificações), as marcadas e
// as já feitas. "Marcar devolutiva" abre o novo atendimento com o tipo Devolutiva.

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ROTULOS_DOS_STATUS } from "@/lib/agenda/cores";
import type { Status } from "@/lib/agenda/dados";
import { FUSO } from "@/lib/agenda/tempo";
import { PainelNovoAtendimento } from "../../agenda/painel-novo-atendimento";
import type { Pendencia } from "../../notificacoes/dados";
import { textoDaDevolutiva } from "../../notificacoes/lista-de-notificacoes";

export type DevolutivaDoPaciente = { id: string; inicio: string; status: Status; profissionais: string[]; futura: boolean };

type Props = {
  pacienteId: string;
  /** Mais recentes primeiro. */
  devolutivas: DevolutivaDoPaciente[];
  pendente: Extract<Pendencia, { tipo: "devolutiva" }> | null;
  tipoDevolutiva: string | null;
};

const dataHora = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const rotulo = new Map(ROTULOS_DOS_STATUS);

export function DevolutivasDoPaciente({ pacienteId, devolutivas, pendente, tipoDevolutiva }: Props) {
  const router = useRouter();
  const [marcando, setMarcando] = useState(false);
  const proximas = devolutivas.filter((d) => d.futura).reverse();
  const anteriores = devolutivas.filter((d) => !d.futura);

  return (
    <section aria-label="Devolutivas" className="flex flex-col gap-3 rounded-3xl bg-surface p-5 shadow-sm ring-1 ring-black/5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">Devolutivas</h2>
        {tipoDevolutiva && (
          <button type="button" onClick={() => setMarcando(true)} className="rounded-full bg-black/[0.04] px-4 py-2 text-sm font-medium hover:bg-black/[0.07]">
            Marcar devolutiva
          </button>
        )}
      </div>

      {pendente && (
        <div role="note" aria-label="Devolutiva a marcar" className="flex flex-col gap-1 rounded-2xl bg-sky-50 px-4 py-3 text-sm text-sky-950 ring-1 ring-sky-200">
          <p className="font-medium">Está na hora de marcar uma devolutiva</p>
          <ul className="list-disc pl-5 text-sky-900">
            {textoDaDevolutiva(pendente).map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      )}

      {[
        { titulo: "Marcadas", lista: proximas },
        { titulo: "Anteriores", lista: anteriores },
      ].map(
        ({ titulo, lista }) =>
          lista.length > 0 && (
            <div key={titulo} className="flex flex-col gap-1">
              <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">{titulo}</h3>
              <ul aria-label={`Devolutivas ${titulo.toLowerCase()}`} className="flex flex-col gap-1 text-sm">
                {lista.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-3 rounded-lg px-2 py-1.5">
                    <span className="first-letter:uppercase">{dataHora.format(new Date(d.inicio))}</span>
                    <span className="text-muted">
                      {d.profissionais.join(", ")} · {rotulo.get(d.status) ?? d.status}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ),
      )}
      {devolutivas.length === 0 && !pendente && <p className="text-sm text-muted">Nenhuma devolutiva.</p>}

      {marcando && tipoDevolutiva && (
        <PainelNovoAtendimento
          inicial={{ pacienteId, tipoId: tipoDevolutiva }}
          aoFechar={() => {
            setMarcando(false);
            router.refresh();
          }}
        />
      )}
    </section>
  );
}
