"use client";

// Atendimentos no mesmo horário da mesma coluna. Quando não cabem lado a lado, viram um
// card só, que ocupa a janela de todos eles (do primeiro início ao último fim), desenhado
// como um monte: o da frente mais acima e à esquerda, outro por trás, mais abaixo e à
// direita, e na última linha "+N atendimentos". Ao tocar (ou clicar), a agenda congela e os cards se separam para
// a pessoa escolher qual abrir.

import { useEffect, useState, type RefObject } from "react";
import { ROTULOS_DOS_STATUS } from "@/lib/agenda/cores";
import type { AtendimentoAgenda } from "@/lib/agenda/dados";
import { corDoCard, fundoDoCard, horarioDoAtendimento } from "./comum";
import { IconeGuia } from "./icone-guia";

type ComHorario = Pick<AtendimentoAgenda, "id" | "inicio" | "fim">;

/**
 * Os da lista ligados a `a` por horários que se cruzam, mesmo que indiretamente (A cruza
 * B, B cruza C), em ordem de início. Inclui o próprio.
 */
export function grupoDeSobrepostos<T extends ComHorario>(a: T, lista: T[]): T[] {
  const ordenados = [...lista].sort((x, y) => x.inicio - y.inicio || x.fim - y.fim);
  let grupo: T[] = [];
  let fim = -Infinity;
  for (const b of ordenados) {
    if (b.inicio >= fim) {
      if (grupo.includes(a)) break;
      grupo = [];
    }
    grupo.push(b);
    fim = Math.max(fim, b.fim);
  }
  return grupo.includes(a) ? grupo : [a];
}

export type GrupoDoCard = {
  /** Quantos atendimentos o grupo tem (1 = sozinho). */
  quantidade: number;
  /** Este é o card que representa o grupo quando eles não cabem lado a lado. */
  frente: boolean;
  inicio: number;
  fim: number;
  /** Cor do card de trás no monte (o seguinte ao da frente). */
  corDeTras: string;
  /** Resumo do grupo, no fim da descrição do card da frente. */
  descricao: string;
};

/** O grupo de `a` na coluna: o card da frente é o primeiro não desmarcado (ou o primeiro). */
export function grupoDoCard<T extends AtendimentoAgenda>(a: T, lista: T[]): GrupoDoCard {
  const grupo = grupoDeSobrepostos(a, lista);
  const frente = grupo.find((b) => b.status !== "desmarcado") ?? grupo[0];
  return {
    corDeTras: corDoCard(grupo.find((b) => b !== frente) ?? frente),
    quantidade: grupo.length,
    frente: frente === a,
    inicio: grupo[0].inicio,
    fim: Math.max(...grupo.map((b) => b.fim)),
    descricao: `${grupo.length} atendimentos neste horário, ${horarioDoAtendimento({ ...a, inicio: grupo[0].inicio, fim: Math.max(...grupo.map((b) => b.fim)) })}`,
  };
}

/** Quanto o card de trás do monte aparece à direita e abaixo do da frente, em px. */
export const DESLOCAMENTO_DO_MONTE = 5;

/** Altura mínima do monte, em px, para caber o nome e a linha "+N atendimentos". */
export const ALTURA_MINIMA_DO_MONTE = 36;

/**
 * O card de trás do monte: uma sombra sólida, da cor dele (um pouco mais forte que o fundo
 * de um card, para se distinguir do da frente), deslocada para baixo e à direita, com borda.
 */
export function cardDeTras(cor: string, deslocamento = DESLOCAMENTO_DO_MONTE): string {
  return `${deslocamento}px ${deslocamento}px 0 0 color-mix(in srgb, ${cor} 45%, white), ${deslocamento}px ${deslocamento}px 0 1px rgba(0,0,0,0.14)`;
}

/**
 * Os cards estão juntos num só? Só quando a coluna é estreita demais para os paralelos
 * ficarem lado a lado na largura mínima (a mesma conta de geometriaDoCard).
 */
export function useEmCascata(card: RefObject<HTMLElement | null>, faixas: number, larguraMinima: number): boolean {
  const [cascata, setCascata] = useState(false);
  useEffect(() => {
    const coluna = card.current?.parentElement;
    if (faixas < 2 || !coluna) return;
    // O observador também avisa a medida inicial.
    const observador = new ResizeObserver(() => setCascata(coluna.clientWidth / faixas - 2 < larguraMinima));
    observador.observe(coluna);
    return () => observador.disconnect();
  }, [card, faixas, larguraMinima]);
  return faixas > 1 && cascata;
}

/**
 * Selo do monte: quantos outros há nele. `extenso` é a linha de baixo do card: "+1
 * atendimento", "+2 atendimentos", ou "+2 atend." quando o card (um @container) é
 * estreito; sem ele, só "+1", para quando falta espaço.
 */
export function SeloSobrepostos({ quantidade, extenso = false }: { quantidade: number; extenso?: boolean }) {
  const outros = quantidade - 1;
  if (extenso)
    return (
      <span data-sobrepostos={quantidade} className="inline-flex min-w-0 items-center gap-1 truncate text-[11px] leading-tight font-semibold tabular-nums">
        <IconeMonte tamanho={10} />
        {`+${outros}`}
        <span className="@[8.5rem]:hidden">atend.</span>
        <span className="hidden @[8.5rem]:inline">{outros === 1 ? "atendimento" : "atendimentos"}</span>
      </span>
    );
  return (
    <span
      data-sobrepostos={quantidade}
      title={`${quantidade} atendimentos neste horário`}
      className="inline-flex shrink-0 items-center gap-px rounded-full bg-black/10 px-1 text-[9px] leading-[14px] font-semibold tabular-nums"
    >
      <IconeMonte tamanho={8} />+{outros}
    </span>
  );
}

function IconeMonte({ tamanho }: { tamanho: number }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 10 10" fill="none" className="shrink-0" aria-hidden>
      <rect x="0.75" y="0.75" width="6.25" height="6.25" rx="1.2" stroke="currentColor" strokeWidth="1.2" />
      <path d="M9.25 3v5a1.2 1.2 0 0 1-1.2 1.25H3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

const ROTULO_DO_STATUS = new Map(ROTULOS_DOS_STATUS);

type EscolhaProps = { atendimentos: AtendimentoAgenda[]; aoEscolher: (id: string) => void; aoFechar: () => void };

/** A agenda congela por trás e os cards daquele horário se abrem, grandes, para escolher. */
export function EscolhaDeSobrepostos({ atendimentos, aoEscolher, aoFechar }: EscolhaProps) {
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => e.key === "Escape" && aoFechar();
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [aoFechar]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Atendimentos no mesmo horário"
      onClick={aoFechar}
      className="fixed inset-0 z-50 flex flex-col overflow-y-auto overscroll-contain bg-black/40 px-5 py-10 backdrop-blur-[2px]"
    >
      {/* my-auto: centraliza quando cabe; com muitos, a lista rola sem cortar o topo. */}
      <div className="mx-auto my-auto flex w-full max-w-sm flex-col gap-2.5">
        <p className="mb-1 text-center text-sm font-medium text-white">{atendimentos.length} atendimentos neste horário</p>
        {atendimentos.map((a, i) => {
          const cor = corDoCard(a);
          return (
            <button
              key={a.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                aoEscolher(a.id);
              }}
              // Saem da mesma posição, um de cima do outro, e se espalham.
              style={{ background: fundoDoCard(cor), animation: "separar-cards 260ms cubic-bezier(.2,.8,.2,1) both", ["--de" as string]: `${-i * 100}%` }}
              className="relative flex shrink-0 flex-col gap-0.5 overflow-hidden rounded-2xl py-3 pr-4 pl-5 text-left shadow-lg ring-1 ring-black/5 active:scale-[0.98]"
            >
              <span className="absolute inset-y-2 left-2 w-1 rounded-full" style={{ background: cor }} aria-hidden />
              <span className="flex items-center gap-2">
                <span className={`min-w-0 flex-1 truncate text-base font-semibold ${a.status === "desmarcado" ? "line-through" : ""}`}>{a.paciente ?? "Sem paciente"}</span>
                {a.guia && <IconeGuia situacao={a.guia} tamanho={16} />}
              </span>
              <span className="text-sm text-muted tabular-nums">
                {horarioDoAtendimento(a)} · {ROTULO_DO_STATUS.get(a.status) ?? a.status}
              </span>
              {(a.plano || a.tipo) && <span className="truncate text-sm text-muted">{[a.plano?.nome, a.tipo].filter(Boolean).join(" · ")}</span>}
            </button>
          );
        })}
        <button type="button" onClick={aoFechar} className="mt-2 self-center rounded-full bg-white/90 px-5 py-2 text-sm font-medium shadow">
          Cancelar
        </button>
      </div>
    </div>
  );
}
