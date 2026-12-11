"use client";

// Visão lado a lado: a semana inteira numa tela. Cada dia é um bloco horizontal
// com uma subcoluna por profissional; o eixo de horários é comum a todos os dias.

import Link from "next/link";
import { useMemo, useRef } from "react";
import type { AtendimentoAgenda, ProfissionalAgenda } from "@/lib/agenda/dados";
import type { DiaEspecial } from "@/lib/agenda/feriados";
import { alturaDoSegmento, montarSegmentos, posicaoY, type Segmento } from "@/lib/agenda/layout";
import { diaDoMes, formatarHora, nomeCurtoDoDia } from "@/lib/agenda/tempo";
import {
  FUNDO_DA_HORA,
  HORARIO_PADRAO,
  classeDaColuna,
  corDoCard,
  descricaoDoAtendimento,
  escalaParaCaber,
  fundoDoCard,
  geometriaDoCard,
  horasExpandidas,
  nomeAbreviado,
  rotuloDaHora,
  type Posicionado,
  MARCA_DO_RASCUNHO,
} from "./comum";
import { useArraste } from "./arraste";
import { ColunaClicavel, type NovoNoHorario } from "./coluna-clicavel";
import { EtiquetaDiaEspecial, FundoSemExpediente, fundoDoCabecalho } from "./dia-especial";
import { IconeGuia } from "./icone-guia";
import { EtiquetaComemoracao, IconeBolo } from "./lembretes";
import { ALTURA_MINIMA_DO_MONTE, DESLOCAMENTO_DO_MONTE, SeloSobrepostos, cardDeTras, grupoDoCard, useEmCascata, type GrupoDoCard } from "./sobrepostos";

// A escala vertical se ajusta para o expediente (08–18) caber na altura visível.
const ESCALA = { padrao: 12, min: 8, max: 26 };
// Com zoom, as subcolunas encolhem até este mínimo antes de a grade rolar na horizontal.
const LARGURA_MIN_SUBCOLUNA = 30;
const CARD = { min: 26, max: 140 };
const CARD_LARGO = 600;
const LARGURA_EIXO = 48;
const ALTURA_CABECALHO = 60;
const ESPACO_ENTRE_DIAS = 10;
// Celular: eixo e espaços estreitos; cada coluna mostra ao menos uns 8 letras do nome
// (se a semana não couber, a grade rola na horizontal, com os horários fixos).
const CELULAR = { subcoluna: 60, eixo: 30, espaco: 3 };
const ESCOPO = "*"; // horas expandidas valem para a semana toda

type Props = {
  dias: string[];
  hoje: string;
  colunas: ProfissionalAgenda[];
  visiveis: AtendimentoAgenda[];
  porColuna: Map<string, Posicionado[]>;
  compactar: boolean;
  expandidos: Set<string>;
  aoExpandir: (escopo: string, s: Segmento) => void;
  aoAbrir: (id: string) => void;
  sufixoUrl: string;
  /** Altura visível do quadro da agenda, em px. */
  alturaVisivel: number | null;
  /** Feriados, pontos facultativos e recessos, por dia. */
  especiais: Record<string, DiaEspecial[]>;
  /** Clique num horário vazio: novo atendimento já preenchido. */
  aoCriarEm: (novo: NovoNoHorario) => void;
  /** Divergências (importado × app) por coluna "dia|profissional". */
  /** Datas comemorativas por dia (estrela no cabeçalho). */
  comemoracoes: Record<string, string[]>;
  /** Calendário pessoal: uma só coluna por dia, sem o nome do profissional e com cards largos. */
  colunaUnica?: boolean;
  /** Tela de celular: medidas compactas. */
  celular?: boolean;
};

export function VisaoLadoALado({ dias, hoje, colunas, visiveis, porColuna, compactar, expandidos, aoExpandir, aoAbrir, sufixoUrl, alturaVisivel, especiais, aoCriarEm, comemoracoes, colunaUnica, celular = false }: Props) {
  const larguraDoEixo = celular ? CELULAR.eixo : LARGURA_EIXO;
  const espacoEntreDias = celular ? CELULAR.espaco : ESPACO_ENTRE_DIAS;
  const px = escalaParaCaber(alturaVisivel && alturaVisivel - ALTURA_CABECALHO - 8, ESCALA);
  const segmentos = useMemo(
    () =>
      montarSegmentos(visiveis, {
        inicioPadrao: HORARIO_PADRAO.inicio,
        fimPadrao: HORARIO_PADRAO.fim,
        compactar,
        expandidos: horasExpandidas(expandidos, ESCOPO),
      }),
    [visiveis, compactar, expandidos],
  );
  const altura = segmentos.reduce((soma, s) => soma + alturaDoSegmento(s, px), 0);
  const nColunas = Math.max(colunas.length, 1);
  const larguraMinima = larguraDoEixo + dias.length * (nColunas * (celular ? CELULAR.subcoluna : LARGURA_MIN_SUBCOLUNA) + espacoEntreDias);

  return (
    <div className="flex" style={{ minWidth: larguraMinima }}>
      {/* Eixo de horários */}
      <div className="sticky left-0 z-20 shrink-0 bg-surface" style={{ width: larguraDoEixo }}>
        <div className="sticky top-0 z-10 bg-surface" style={{ height: ALTURA_CABECALHO }} />
        {segmentos.map((s, i) =>
          s.compacto ? (
            <button
              key={s.inicio}
              type="button"
              onClick={() => aoExpandir(ESCOPO, s)}
              title={`Sem atendimentos das ${formatarHora(s.inicio)} às ${formatarHora(s.fim)}. Clique para expandir.`}
              className={`block w-full text-right text-[10px] leading-none tabular-nums text-muted/70 hover:text-accent ${celular ? "pr-1" : "pr-2"}`}
              style={{ height: alturaDoSegmento(s, px) }}
            >
              {s.inicio / 60}–{s.fim / 60}h
            </button>
          ) : (
            <div key={s.inicio} className="relative" style={{ height: alturaDoSegmento(s, px) }}>
              <span className={`absolute tabular-nums text-muted ${celular ? "right-1 text-[10px]" : "right-2 text-[11px]"} ${i === 0 || segmentos[i - 1].compacto ? "top-0.5" : "-top-2"}`}>
                {rotuloDaHora(s.inicio, celular)}
              </span>
            </div>
          ),
        )}
      </div>

      {/* Dias */}
      {dias.map((dia) => {
        const ehHoje = dia === hoje;
        const total = visiveis.filter((a) => a.data === dia && a.status !== "desmarcado").length;
        return (
          <section
            key={dia}
            aria-label={dia}
            className={`flex min-w-0 flex-1 flex-col rounded-2xl ${ehHoje ? "bg-accent-soft/40" : ""}`}
            style={{ marginRight: espacoEntreDias }}
          >
            {/* Cabeçalho do dia */}
            <div
              className={`sticky top-0 z-10 flex flex-col rounded-t-2xl ${ehHoje ? "bg-[color-mix(in_srgb,var(--accent-soft)_40%,white)]" : "bg-surface"}`}
              style={{ height: ALTURA_CABECALHO, background: fundoDoCabecalho(especiais[dia]) }}
            >
              {/* No celular, em duas linhas: dia e, abaixo, quantos atendimentos. */}
              <Link
                href={`/agenda?dia=${dia}${sufixoUrl}`}
                title="Abrir o dia"
                className={`group flex flex-1 items-center justify-center ${celular ? "flex-col gap-0 pt-0.5" : "gap-1.5"}`}
              >
                <span className="flex items-center gap-1">
                  <span className={`font-medium uppercase tracking-wide text-muted ${celular ? "text-[10px]" : "text-xs"}`}>{nomeCurtoDoDia(dia)}</span>
                  <span
                    className={`flex items-center justify-center rounded-full font-semibold tabular-nums transition ${celular ? "size-6 text-[13px]" : "size-7 text-sm"} ${
                      ehHoje ? "bg-accent text-white" : "group-hover:bg-black/5"
                    }`}
                  >
                    {diaDoMes(dia)}
                  </span>
                  {celular && <EtiquetaDiaEspecial dias={especiais[dia]} soIcone />}
                  {celular && <EtiquetaComemoracao nomes={comemoracoes[dia]} soIcone />}
                </span>
                <span className={`whitespace-nowrap text-muted ${celular ? "text-[10px] leading-tight" : "text-xs"}`}>
                  {total} {celular ? "atend." : total === 1 ? "atendimento" : "atendimentos"}
                </span>
                {!celular && <EtiquetaDiaEspecial dias={especiais[dia]} compacta />}
                {!celular && <EtiquetaComemoracao nomes={comemoracoes[dia]} compacta />}
              </Link>
              <div className="flex px-0.5 pb-1.5">
                {!colunaUnica && colunas.map((p, i) => (
                  <div key={p.id} className={`flex min-w-0 flex-1 justify-center px-px ${classeDaColuna(i)}`} title={p.nome}>
                    <span className="truncate text-[10px] font-semibold text-muted">{nomeAbreviado(p.nome)}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Corpo do dia */}
            <div className="relative" style={{ height: altura }}>
              <FundoSemExpediente dias={especiais[dia]} />
              <div className="absolute inset-0" aria-hidden>
                {segmentos.map((s, i) => (
                  <div
                    key={s.inicio}
                    className={s.compacto ? "flex items-center" : i > 0 ? "border-t border-[var(--grid-hour)]" : ""}
                    style={{ height: alturaDoSegmento(s, px), backgroundImage: s.compacto ? undefined : FUNDO_DA_HORA }}
                  >
                    {s.compacto && <span className="mx-2 h-px flex-1 border-t border-dashed border-black/10" />}
                  </div>
                ))}
              </div>
              <div className="pointer-events-none absolute inset-0 flex px-0.5">
                {colunas.map((p, i) => (
                  <ColunaClicavel
                    key={p.id}
                    dia={dia}
                    profissionalId={p.id}
                    segmentos={segmentos}
                    px={px}
                    aoExpandir={(s) => aoExpandir(ESCOPO, s)}
                    aoCriar={aoCriarEm}
                    compacta
                    className={`relative min-w-0 flex-1 px-px ${classeDaColuna(i)}`}
                  >
                    {(porColuna.get(`${dia}|${p.id}`) ?? []).map((a, _, lista) => {
                      const grupo = grupoDoCard(a, lista);
                      return (
                      <CardCompacto
                        key={a.id}
                        atendimento={a}
                        grupo={grupo}
                        topoDoGrupo={posicaoY(grupo.inicio, segmentos, px)}
                        alturaDoGrupo={posicaoY(grupo.fim, segmentos, px) - posicaoY(grupo.inicio, segmentos, px)}
                        top={posicaoY(a.inicio, segmentos, px)}
                        altura={posicaoY(a.fim, segmentos, px) - posicaoY(a.inicio, segmentos, px)}
                        profissionalId={p.id}
                        colunaUnica={colunaUnica}
                        celular={celular}
                        aoAbrir={() => aoAbrir(a.id)}
                      />
                      );
                    })}
                  </ColunaClicavel>
                ))}
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}

type CardProps = {
  atendimento: Posicionado;
  top: number;
  altura: number;
  /** Coluna em que este card está (de onde sai, se arrastado). */
  profissionalId: string;
  colunaUnica?: boolean;
  celular?: boolean;
  /** Os do mesmo horário na coluna; sem espaço lado a lado, viram um card só. */
  grupo: GrupoDoCard;
  topoDoGrupo: number;
  alturaDoGrupo: number;
  aoAbrir: () => void;
};

function CardCompacto({ atendimento: a, top, altura, profissionalId, colunaUnica, celular, grupo, topoDoGrupo, alturaDoGrupo, aoAbrir }: CardProps) {
  const { estado: arraste, iniciar, cliqueSuprimido } = useArraste();
  const sendoArrastado = arraste?.ativo && arraste.atendimento.id === a.id;
  const cor = corDoCard(a);
  const desmarcado = a.status === "desmarcado";
  const botao = useRef<HTMLButtonElement>(null);
  // Sem espaço lado a lado, os do mesmo horário viram um card só (o da frente), que ocupa a
  // janela de todos e leva o selo "+N"; os outros ficam ocultos por baixo.
  const junto = useEmCascata(botao, a.faixas, CARD.min) && grupo.quantidade > 1;
  const oculto = junto && !grupo.frente;
  const descricao = junto && grupo.frente ? `${descricaoDoAtendimento(a)} · ${grupo.descricao}` : descricaoDoAtendimento(a);
  // O monte: o da frente perde um pouco da direita e da base, onde aparece o de trás.
  const monte = junto ? DESLOCAMENTO_DO_MONTE - 1 : 0;
  const alturaUtil = junto ? Math.max(alturaDoGrupo, ALTURA_MINIMA_DO_MONTE - 6) - monte : altura;
  const selo = junto ? grupo.quantidade : 1;
  const duasLinhas = alturaUtil >= (junto ? 26 : 30);
  const geometria = geometriaDoCard(junto ? 0 : a.faixa, junto ? 1 : a.faixas, CARD.min, colunaUnica ? CARD_LARGO : CARD.max);
  const temIcones = a.pendente || !!a.guia || selo > 1;
  const icones = temIcones && (
    <span className="flex shrink-0 items-center gap-0.5">
      {selo > 1 && !duasLinhas && <SeloSobrepostos quantidade={selo} />}
      {a.guia && <IconeGuia situacao={a.guia} tamanho={celular ? 9 : 10} />}
      {a.pendente &&
        (celular ? (
          <span data-pendente title="Já terminou e ainda não tem registro" className="size-2 rounded-full bg-amber-500" aria-hidden />
        ) : (
          <span data-pendente title="Já terminou e ainda não tem registro" className="flex size-3.5 items-center justify-center rounded-full bg-amber-500 text-[9px] leading-none font-bold text-white" aria-hidden>
            !
          </span>
        ))}
    </span>
  );

  return (
    <button
      ref={botao}
      type="button"
      onPointerDown={(e) => iniciar(e, a, profissionalId)}
      onClick={(e) => {
        e.stopPropagation(); // não abrir também o "novo atendimento" da coluna
        if (!cliqueSuprimido()) aoAbrir(); // depois de arrastar, o clique não abre o card
      }}
      title={descricao}
      aria-label={descricao}
      aria-hidden={oculto || undefined}
      tabIndex={oculto ? -1 : undefined}
      data-atendimento={a.id}
      data-cascata={junto ? "" : undefined}
      className={`@container absolute overflow-hidden rounded-md ${oculto ? "pointer-events-none invisible" : "pointer-events-auto"} text-left text-foreground transition hover:z-10 hover:shadow-md focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
        a.esmaecido ? "opacity-25 grayscale" : desmarcado ? "opacity-50" : sendoArrastado ? "opacity-30" : ""
      } ${a.status === "faltou" ? "ring-2 ring-[var(--danger)]" : a.pendente ? "ring-2 ring-amber-500" : ""} ${a.rascunho ? MARCA_DO_RASCUNHO : ""}`}
      data-rascunho={a.rascunho}
      data-esmaecido={a.esmaecido ? "" : undefined}
      style={{
        top: (junto ? topoDoGrupo : top) + 1,
        height: Math.max(alturaUtil - 2, 12),
        left: geometria.left,
        width: junto ? `calc(${geometria.width} - ${monte}px)` : geometria.width,
        background: fundoDoCard(cor),
        boxShadow: `inset 3px 0 0 ${cor}${junto ? `, ${cardDeTras(grupo.corDeTras, monte)}` : ""}`,
      }}
    >
      {/* Nome e, abaixo, o horário com os ícones à direita (num card de uma linha só, os
          ícones vão no fim da linha do nome): nada fica por cima do nome. */}
      <span className={`flex items-center gap-0.5 pt-0.5 pr-0.5 ${celular ? "pl-[5px]" : "pl-[6px]"}`}>
        <span className={`min-w-0 flex-1 truncate text-[11px] leading-tight font-medium ${desmarcado ? "line-through" : ""}`}>
          {a.aniversario && (
            <span className="mr-0.5 inline-block align-[-2px] text-pink-600" title="Aniversário hoje" data-aniversario>
              <IconeBolo tamanho={10} />
            </span>
          )}
          {(colunaUnica ? (a.paciente && celular ? nomeAbreviado(a.paciente) : a.paciente) : a.paciente?.split(" ")[0]) ?? "—"}
        </span>
        {!duasLinhas && icones}
      </span>
      {duasLinhas && (
        <span className={`flex items-center gap-0.5 pr-0.5 ${celular ? "pl-[5px]" : "pl-[6px]"}`}>
          {/* No monte, a linha de baixo diz quantos há nele. */}
          {junto ? (
            <span className="flex min-w-0 flex-1 text-[10px]">
              <SeloSobrepostos quantidade={selo} extenso={!!colunaUnica} />
            </span>
          ) : (
            <span className="min-w-0 flex-1 truncate text-[10px] leading-tight tabular-nums text-muted">{formatarHora(a.inicio)}</span>
          )}
          {icones}
        </span>
      )}
    </button>
  );
}
