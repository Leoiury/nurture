import Link from "next/link";
import { FUSO } from "@/lib/agenda/tempo";
import type { Proposta } from "./dados";

// Propostas de registro feitas no "ver como": o profissional abre para aprovar ou recusar;
// o Desenvolvedor vê as próprias pendentes (e pode desfazer na mesma página).

const doAtendimento = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export function PropostasDeRegistro({ paraDecidir, minhas }: { paraDecidir: Proposta[]; minhas: Proposta[] }) {
  return (
    <>
      {paraDecidir.length > 0 && (
        <Secao titulo="Propostas de registro" texto="Textos sugeridos pelo Desenvolvedor para os seus registros. Só valem se você aprovar." propostas={paraDecidir} rotulo="Revisar" />
      )}
      {minhas.length > 0 && <Secao titulo="Suas propostas pendentes" texto="Aguardando o profissional. Você pode desfazer enquanto ninguém decidiu." propostas={minhas} rotulo="Abrir" />}
    </>
  );
}

function Secao({ titulo, texto, propostas, rotulo }: { titulo: string; texto: string; propostas: Proposta[]; rotulo: string }) {
  return (
    <section aria-label={titulo} className="flex flex-col gap-2 rounded-3xl bg-amber-50 p-5 text-sm ring-1 ring-amber-200">
      <h2 className="font-semibold text-amber-950">{titulo}</h2>
      <p className="text-amber-900">{texto}</p>
      <ul className="flex flex-col gap-1">
        {propostas.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface px-3 py-2 ring-1 ring-black/5">
            <span>
              <strong className="font-medium">{p.paciente?.nome ?? "Paciente"}</strong>
              {p.inicio && <span className="text-muted"> · {doAtendimento.format(new Date(p.inicio))}</span>}
              <span className="text-muted">
                {" "}
                · registro de {p.profissional} · por {p.propostoPor}
              </span>
            </span>
            <Link href={`/atendimento/${p.atendimentoId}/proposta/${p.id}`} className="rounded-full bg-accent px-3 py-1 text-xs font-medium text-white hover:brightness-110">
              {rotulo}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
