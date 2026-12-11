"use client";

// Gestos de toque na grade da agenda:
// - pinça abrindo sobre um dia da semana → abre aquele dia;
// - pinça fechando no dia → volta para a semana;
// - deslizar para o lado → período anterior ou próximo, só quando a grade não rola na
//   horizontal (senão deslizar é rolar).
// Dentro da grade a pinça não amplia a página (touch-action no quadro); fora dela, sim.

import { useEffect, useRef, type RefObject } from "react";

type Acoes = {
  /** Pinça abrindo: recebe o dia (AAAA-MM-DD) sob os dedos. */
  aoAbrirDia: (dia: string) => void;
  /** Pinça fechando. */
  aoFecharDia: () => void;
  /** Deslizar: -1 (para a direita, período anterior) ou 1 (próximo). */
  aoDeslizar: (direcao: -1 | 1) => void;
};

const LIMIAR_ABRIR = 1.35;
const LIMIAR_FECHAR = 0.75;
const DESLIZE_MIN_PX = 70;
// Um deslize é um gesto rápido (mais lento que isso é a pessoa lendo ou rolando).
const DESLIZE_MAX_MS = 400;

type Toque = { x: number; y: number };

function distancia(a: Toque, b: Toque): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function pontos(lista: TouchList): Toque[] {
  return Array.from(lista, (t) => ({ x: t.clientX, y: t.clientY }));
}

export function useGestosDaAgenda(quadro: RefObject<HTMLElement | null>, acoes: Acoes) {
  const ref = useRef(acoes);
  useEffect(() => {
    ref.current = acoes;
  });

  useEffect(() => {
    const el = quadro.current;
    if (!el) return;
    let pinca: { inicial: number; atual: number; meio: Toque } | null = null;
    let deslize: { inicio: Toque; quando: number; cancelado: boolean } | null = null;

    function aoTocar(e: TouchEvent) {
      if (e.touches.length === 2) {
        const [a, b] = pontos(e.touches);
        const d = distancia(a, b);
        pinca = { inicial: d, atual: d, meio: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
        deslize = null;
      } else if (e.touches.length === 1) {
        const [a] = pontos(e.touches);
        deslize = { inicio: a, quando: Date.now(), cancelado: false };
      } else {
        deslize = null;
      }
    }

    function aoMover(e: TouchEvent) {
      if (pinca && e.touches.length === 2) {
        e.preventDefault(); // a pinça é da agenda, não do navegador
        const [a, b] = pontos(e.touches);
        pinca.atual = distancia(a, b);
      }
    }

    function aoSoltar(e: TouchEvent) {
      if (pinca && e.touches.length < 2) {
        const razao = pinca.atual / pinca.inicial;
        const meio = pinca.meio;
        pinca = null;
        deslize = null;
        if (razao >= LIMIAR_ABRIR) {
          const secao = document.elementFromPoint(meio.x, meio.y)?.closest<HTMLElement>("section[aria-label]");
          const dia = secao?.getAttribute("aria-label");
          if (dia && /^\d{4}-\d{2}-\d{2}$/.test(dia)) ref.current.aoAbrirDia(dia);
        } else if (razao <= LIMIAR_FECHAR) {
          ref.current.aoFecharDia();
        }
        return;
      }
      if (!deslize || e.changedTouches.length !== 1) return;
      const fim = { x: e.changedTouches[0].clientX, y: e.changedTouches[0].clientY };
      const { inicio, quando } = deslize;
      deslize = null;
      const dx = fim.x - inicio.x;
      const dy = fim.y - inicio.y;
      if (Date.now() - quando > DESLIZE_MAX_MS || Math.abs(dx) < DESLIZE_MIN_PX || Math.abs(dy) > Math.abs(dx) * 0.5) return;
      // A grade rola na horizontal: deslizar é rolar.
      if (el!.scrollWidth - el!.clientWidth > 1) return;
      ref.current.aoDeslizar(dx > 0 ? -1 : 1);
    }

    el.addEventListener("touchstart", aoTocar, { passive: true });
    el.addEventListener("touchmove", aoMover, { passive: false });
    el.addEventListener("touchend", aoSoltar, { passive: true });
    el.addEventListener("touchcancel", aoSoltar, { passive: true });
    return () => {
      el.removeEventListener("touchstart", aoTocar);
      el.removeEventListener("touchmove", aoMover);
      el.removeEventListener("touchend", aoSoltar);
      el.removeEventListener("touchcancel", aoSoltar);
    };
  }, [quadro]);
}
