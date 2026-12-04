"use client";

// Coluna de um profissional num dia: um horário vazio abre o formulário de novo
// atendimento já preenchido (profissional, dia, horário). Para evitar marcações
// acidentais: com o mouse, Shift + clique (a prévia aparece com a tecla
// pressionada); no toque, segurar o dedo sobre o horário. Clicar numa faixa
// compactada a expande. Um clique simples só seleciona o horário (para o teclado:
// N marca, Ctrl+V cola, setas mudam o horário).

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { encaixar, minutosNaPosicao, posicaoY, type Segmento } from "@/lib/agenda/layout";
import { formatarHora } from "@/lib/agenda/tempo";
import { TEMPO_DE_TOQUE_LONGO, TOLERANCIA_DO_TOQUE, comModificador, useArraste } from "./arraste";
import { DICA_DO_CURSOR, useCursorDaGrade } from "./cursor-da-grade";
import { FundoDaTemporaria } from "./escala-temporaria-na-grade";

export type NovoNoHorario = { data: string; hora: string; profissionalId: string };

type Props = {
  dia: string;
  profissionalId: string;
  segmentos: Segmento[];
  px: number;
  aoExpandir: (s: Segmento) => void;
  aoCriar: (novo: NovoNoHorario) => void;
  /** Visão compacta (lado a lado): prévia sem texto. */
  compacta?: boolean;
  className?: string;
  children: ReactNode;
};

const DURACAO_DA_PREVIA = 45;

export function ColunaClicavel({ dia, profissionalId, segmentos, px, aoExpandir, aoCriar, compacta, className = "", children }: Props) {
  const [previa, setPrevia] = useState<number | null>(null);
  const { estado: arraste, registrarColuna, modificador, dica, cliqueSuprimido, outros } = useArraste();
  const { cursor, card: cardNoCursor, selecionar, registrar } = useCursorDaGrade();
  const chave = `${dia}|${profissionalId}`;
  // Toque em andamento sobre um horário vazio (segurando para marcar).
  const [segurando, setSegurando] = useState(false);
  const toque = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const ultimoPonteiro = useRef<string>("mouse");

  // Geometria da coluna, para o arraste converter a posição do ponteiro em horário.
  useEffect(() => {
    registrarColuna(chave, { segmentos, px });
    return () => registrarColuna(chave, null);
  }, [chave, segmentos, px, registrarColuna]);

  // Os trechos de horário, para as setas do teclado pularem as faixas compactadas.
  useEffect(() => {
    registrar(chave, segmentos);
    return () => registrar(chave, null);
  }, [chave, segmentos, registrar]);
  const selecionado = cursor && cursor.dia === dia && cursor.profissionalId === profissionalId ? cursor.minuto : null;
  // A moldura: o card inteiro, se houver um no horário; senão, 15 minutos.
  const moldura = selecionado === null ? null : cardNoCursor ? cardNoCursor : { inicio: selecionado, fim: selecionado + 15 };

  useEffect(() => () => clearTimeout(toque.current?.timer), []);

  // Destino do card sendo arrastado, se for esta coluna.
  const destino =
    arraste?.ativo && arraste.alvo?.dia === dia && arraste.alvo.profissionalId === profissionalId ? arraste.alvo.minuto : null;
  const duracaoArrastada = arraste ? arraste.atendimento.fim - arraste.atendimento.inicio : 0;
  // Ao arrastar: os horários deste paciente com outros profissionais neste dia, em cinza.
  const doPaciente = arraste?.ativo ? outros.filter((o) => o.pacienteId === arraste.atendimento.pacienteId && o.data === dia) : [];

  function posicao(e: MouseEvent<HTMLDivElement>) {
    // Sobre um card, quem responde é o card.
    if ((e.target as HTMLElement).closest("button[data-atendimento]")) return null;
    return minutosNaPosicao(e.clientY - e.currentTarget.getBoundingClientRect().top, segmentos, px);
  }

  function soltarToque() {
    clearTimeout(toque.current?.timer);
    toque.current = null;
    setSegurando(false);
    setPrevia(null);
  }

  const mostrarPrevia = previa !== null && !arraste?.ativo && (modificador || segurando);

  return (
    <div
      data-coluna={chave}
      className={`pointer-events-auto select-none [-webkit-touch-callout:none] ${modificador ? "cursor-cell" : ""} ${className}`}
      onPointerDown={(e) => {
        ultimoPonteiro.current = e.pointerType;
        if (e.pointerType === "mouse") return;
        const p = posicao(e);
        if (!p || p.segmento.compacto) return;
        const minuto = encaixar(p.minutos);
        clearTimeout(toque.current?.timer);
        toque.current = {
          x: e.clientX,
          y: e.clientY,
          timer: setTimeout(() => {
            soltarToque();
            navigator.vibrate?.(15);
            aoCriar({ data: dia, hora: formatarHora(minuto), profissionalId });
          }, TEMPO_DE_TOQUE_LONGO),
        };
        setSegurando(true);
        setPrevia(minuto);
      }}
      onPointerMove={(e) => {
        ultimoPonteiro.current = e.pointerType; // aparelhos com mouse e toque
        const t = toque.current;
        if (t && Math.hypot(e.clientX - t.x, e.clientY - t.y) > TOLERANCIA_DO_TOQUE) soltarToque(); // rolando a tela
      }}
      onPointerUp={() => toque.current && soltarToque()}
      onPointerCancel={() => toque.current && soltarToque()}
      onContextMenu={(e) => {
        if (toque.current || ultimoPonteiro.current !== "mouse") e.preventDefault();
      }}
      onMouseMove={(e) => {
        if (ultimoPonteiro.current !== "mouse") return;
        if (arraste?.ativo) return setPrevia(null);
        const p = posicao(e);
        const minuto = p && !p.segmento.compacto ? encaixar(p.minutos) : null;
        if (minuto !== previa) setPrevia(minuto);
      }}
      onMouseLeave={() => !toque.current && setPrevia(null)}
      onClick={(e) => {
        // Soltar um card arrastado dispara um clique aqui (ancestral comum): não é marcação.
        if (cliqueSuprimido()) return;
        const p = posicao(e);
        if (!p) return;
        if (p.segmento.compacto) return aoExpandir(p.segmento);
        if (ultimoPonteiro.current !== "mouse") return; // no toque, marca segurando o dedo
        if (!comModificador(e)) {
          selecionar({ dia, profissionalId, minuto: encaixar(p.minutos) });
          return dica(DICA_DO_CURSOR);
        }
        aoCriar({ data: dia, hora: formatarHora(encaixar(p.minutos)), profissionalId });
      }}
    >
      {doPaciente.map((o) => (
        <div
          key={o.inicio}
          aria-hidden
          data-horario-com-outro
          className="pointer-events-none absolute inset-x-0 z-10 overflow-hidden rounded-md bg-black/25 px-1.5 pt-0.5 text-[11px] font-medium"
          style={{ top: posicaoY(o.inicio, segmentos, px), height: posicaoY(o.fim, segmentos, px) - posicaoY(o.inicio, segmentos, px) }}
        >
          {o.profissionais.join(", ")}
        </div>
      ))}
      {destino !== null && arraste && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-1 z-20 overflow-hidden rounded-lg border-2 border-accent bg-accent-soft/90 px-2 pt-0.5 text-[11px] font-medium text-accent shadow-lg"
          style={{
            top: posicaoY(destino, segmentos, px) + 1,
            height: Math.max(posicaoY(destino + duracaoArrastada, segmentos, px) - posicaoY(destino, segmentos, px) - 2, 12),
          }}
        >
          {!compacta && `${formatarHora(destino)} · ${arraste.atendimento.paciente ?? ""}`}
        </div>
      )}
      {mostrarPrevia && (
        <div
          aria-hidden
          data-previa-novo
          className={`pointer-events-none absolute inset-x-1 overflow-hidden rounded-lg border border-dashed border-accent/60 bg-accent-soft/60 text-accent ${
            compacta ? "" : "px-2 pt-0.5 text-[11px] font-medium"
          } ${segurando ? "animate-pulse" : ""}`}
          style={{ top: posicaoY(previa, segmentos, px) + 1, height: Math.max(posicaoY(previa + DURACAO_DA_PREVIA, segmentos, px) - posicaoY(previa, segmentos, px) - 2, 10) }}
        >
          {!compacta && (segurando ? `Segure… ${formatarHora(previa)}` : `+ ${formatarHora(previa)}`)}
        </div>
      )}
      <FundoDaTemporaria chave={chave} segmentos={segmentos} px={px} />
      {children}
      {/* Horário selecionado (teclado): moldura por cima dos cards, sem bloquear cliques. */}
      {selecionado !== null && moldura && (
        <div
          aria-hidden
          data-cursor={`${chave}|${formatarHora(selecionado)}`}
          data-cursor-no-card={cardNoCursor ? "" : undefined}
          className={`pointer-events-none absolute inset-x-0.5 z-20 rounded-lg ring-2 ring-accent ${cardNoCursor ? "ring-offset-1" : ""}`}
          style={{ top: posicaoY(moldura.inicio, segmentos, px), height: Math.max(posicaoY(moldura.fim, segmentos, px) - posicaoY(moldura.inicio, segmentos, px), 6) }}
        />
      )}
    </div>
  );
}
