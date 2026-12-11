"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { decidirProposta, desfazerProposta } from "../../../actions";

type Props = { atendimentoId: string; propostaId: string; podeDecidir: boolean; podeDesfazer: boolean };

export function DecisaoDaProposta({ atendimentoId, propostaId, podeDecidir, podeDesfazer }: Props) {
  const router = useRouter();
  const [trabalhando, setTrabalhando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function fazer(acao: "aprovar" | "recusar" | "desfazer") {
    setTrabalhando(true);
    setErro(null);
    const falha = { ok: false as const, erro: "Falha de conexão." };
    const r = await (acao === "desfazer" ? desfazerProposta(propostaId) : decidirProposta(propostaId, acao === "aprovar")).catch(() => falha);
    setTrabalhando(false);
    if (!r.ok) return setErro(r.erro);
    router.push(acao === "aprovar" ? `/atendimento/${atendimentoId}` : "/notificacoes");
    router.refresh();
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-wrap items-center justify-end gap-3 px-4 py-3 max-sm:pr-20 sm:px-6">
      {erro && (
        <p role="alert" className="pointer-events-auto rounded-full bg-surface px-3 py-1.5 text-sm text-danger shadow-sm">
          {erro}
        </p>
      )}
      <div className="pointer-events-auto flex flex-wrap items-center gap-2">
        {podeDesfazer && (
          <button type="button" disabled={trabalhando} onClick={() => void fazer("desfazer")} className="rounded-full bg-surface px-4 py-2.5 text-sm font-medium text-danger shadow-md ring-1 ring-black/5 hover:shadow-lg disabled:opacity-50">
            Desfazer proposta
          </button>
        )}
        {podeDecidir && (
          <>
            <button type="button" disabled={trabalhando} onClick={() => void fazer("recusar")} className="rounded-full bg-surface px-4 py-2.5 text-sm font-medium shadow-md ring-1 ring-black/5 hover:shadow-lg disabled:opacity-50">
              Recusar
            </button>
            <button type="button" disabled={trabalhando} onClick={() => void fazer("aprovar")} className="rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white shadow-lg shadow-black/20 transition hover:brightness-110 disabled:opacity-50">
              Aprovar
            </button>
          </>
        )}
      </div>
    </div>
  );
}
