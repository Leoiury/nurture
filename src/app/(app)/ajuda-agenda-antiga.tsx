"use client";

// Pedido de ajuda ao profissional: na agenda que veio do sistema antigo, ele ficou com dois
// pacientes no mesmo horário. Aparece ao abrir o app enquanto houver casos dele; "Agora não"
// adia até o dia seguinte. Some sozinho quando não há mais casos.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";

const CHAVE = "nurture:ajuda-agenda-antiga";
const EVENTO = "nurture:ajuda-agenda-antiga";
let adiadoEmMemoria = "";

const hoje = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

function lerAdiado() {
  try {
    return localStorage.getItem(CHAVE) ?? "";
  } catch {
    return adiadoEmMemoria;
  }
}

function assinar(aoMudar: () => void) {
  window.addEventListener(EVENTO, aoMudar);
  return () => window.removeEventListener(EVENTO, aoMudar);
}

function adiar() {
  adiadoEmMemoria = hoje();
  try {
    localStorage.setItem(CHAVE, adiadoEmMemoria);
  } catch {
    // armazenamento indisponível: vale só enquanto a página estiver aberta
  }
  window.dispatchEvent(new Event(EVENTO));
}

export function AjudaAgendaAntiga({ quantidade }: { quantidade: number }) {
  const caminho = usePathname();
  // No servidor, considera adiado: a caixa só aparece depois de ler o navegador.
  const adiado = useSyncExternalStore(assinar, lerAdiado, () => hoje());
  if (quantidade === 0 || adiado === hoje() || caminho.startsWith("/notificacoes")) return null;

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/20" aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pedido de ajuda"
        className="fixed top-1/2 left-1/2 z-50 flex w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-3xl bg-surface p-6 text-sm shadow-2xl"
      >
        <h2 className="text-lg font-semibold">Ei, consegue me dar uma ajudinha? 🙂</h2>
        <p>
          Quando a agenda veio do sistema antigo, alguns horários ficaram com dois pacientes marcados ao mesmo tempo com você. Só você sabe quem realmente
          vem: pode confirmar para a gente?
        </p>
        <p>
          {quantidade === 1 ? "É só 1 caso" : `São ${quantidade} casos`}, e cada um leva um clique. O atendimento de quem não vem sai da agenda (fica guardado, e
          a recepção fica sabendo).
        </p>
        <p className="text-muted">— Equipe de desenvolvimento</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={adiar} className="rounded-full bg-black/[0.04] px-4 py-2 font-medium hover:bg-black/[0.07]">
            Agora não
          </button>
          <Link href="/notificacoes#agenda-antiga" className="rounded-full bg-accent px-4 py-2 font-medium text-white hover:brightness-110">
            {quantidade === 1 ? "Ver o caso" : `Ver os ${quantidade} casos`}
          </Link>
        </div>
      </div>
    </>
  );
}
