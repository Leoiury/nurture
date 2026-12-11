"use client";

// Visão empilhada: colunas = profissionais; os dias ficam um abaixo do outro,
// cada um com suas próprias horas.

import Link from "next/link";
import { useMemo, useRef } from "react";
import type { AtendimentoAgenda, ProfissionalAgenda } from "@/lib/agenda/dados";
import type { DiaEspecial } from "@/lib/agenda/feriados";
import { alturaDoSegmento, montarSegmentos, posicaoY, type Segmento } from "@/lib/agenda/layout";
import { diaDoMes, formatarHora, nomeCurtoDoDia, nomeCurtoDoMes, nomeLongoDoDia } from "@/lib/agenda/tempo";
import {
  FUNDO_DA_HORA,
  FUNDO_DA_HORA_AMPLIADA,
  HORARIO_PADRAO,
  classeDaColuna,
  corDoCard,
  descricaoDoAtendimento,
  escalaParaCaber,
  fundoDoCard,
  geometriaDoCard,
  horarioDoAtendimento,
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

type Modo = "semana" | "dia";

// A escala vertical se ajusta para o expediente de um dia caber na altura visível.
const ESCALA = { padrao: 14, min: 9, max: 30 };
// Visão ampliada: escala fixa e alta (112 px por hora), sem ajuste à tela.
const PX_AMPLIADA = 28;
// Com zoom, as colunas encolhem até este mínimo antes de a grade rolar na horizontal.
const LARGURA_MIN_COLUNA = 132;
const CARD = { min: 72, max: 280 };
const LARGURA_EIXO = 52;
const ALTURA_CABECALHO_PROF = 40;
const ALTURA_CABECALHO_DIA = 32;
// Celular: eixo estreito e colunas menores (cabem 3 a 4 profissionais; o resto rola na horizontal).
const CELULAR = { coluna: 96, eixo: 30, cardMin: 60 };

type Props = {
  modo: Modo;
  dias: string[];
  hoje: string;
  colunas: ProfissionalAgenda[];
  visiveis: AtendimentoAgenda[];
  porColuna: Map<string, Posicionado[]>;
  compactar: boolean;
  expandidos: Set<string>;
  aoExpandir: (escopo: string, s: Segmento) => void;
  aoAbrir: (id: string) => void;
  /** Sufixo de URL que preserva a visão escolhida ao abrir um dia. */
  sufixoUrl: string;
  /** Altura visível do quadro da agenda, em px. */
  alturaVisivel: number | null;
  /** Linhas e cards maiores, com escala fixa (ignora o ajuste para 08–18 caber na tela). */
  ampliada: boolean;
  /** Feriados, pontos facultativos e recessos, por dia. */
  especiais: Record<string, DiaEspecial[]>;
  /** Clique num horário vazio: novo atendimento já preenchido. */
  aoCriarEm: (novo: NovoNoHorario) => void;
  /** Divergências (importado × app) por coluna "dia|profissional". */
  /** Datas comemorativas por dia (estrela no cabeçalho). */
  comemoracoes: Record<string, string[]>;
  /** Tela de celular: medidas compactas. */
  celular?: boolean;
  /** Celular: tocar no nome do profissional mostra só ele. */
  aoIsolar?: (profissionalId: string) => void;
};

export function VisaoEmpilhada({ modo, dias, hoje, colunas, visiveis, porColuna, compactar, expandidos, aoExpandir, aoAbrir, sufixoUrl, alturaVisivel, ampliada, especiais, aoCriarEm, comemoracoes, celular = false, aoIsolar }: Props) {
  const larguraDoEixo = celular ? CELULAR.eixo : LARGURA_EIXO;
  const px = ampliada
    ? PX_AMPLIADA
    : escalaParaCaber(alturaVisivel && alturaVisivel - ALTURA_CABECALHO_PROF - ALTURA_CABECALHO_DIA - 8, ESCALA);

  // Cada dia tem seus próprios segmentos: as horas vazias de um dia não dependem dos outros.
  const segmentosPorDia = useMemo(() => {
    const m = new Map<string, Segmento[]>();
    for (const dia of dias) {
      m.set(
        dia,
        montarSegmentos(
          visiveis.filter((a) => a.data === dia),
          { inicioPadrao: HORARIO_PADRAO.inicio, fimPadrao: HORARIO_PADRAO.fim, compactar, expandidos: horasExpandidas(expandidos, dia) },
        ),
      );
    }
    return m;
  }, [dias, visiveis, compactar, expandidos]);

  return (
    <div style={{ minWidth: larguraDoEixo + Math.max(colunas.length, 1) * (celular ? CELULAR.coluna : LARGURA_MIN_COLUNA) }}>
      {/* Profissionais */}
      <div className="sticky top-0 z-30 flex border-b border-black/[0.06] bg-surface/95 backdrop-blur" style={{ height: ALTURA_CABECALHO_PROF }}>
        <div className="sticky left-0 z-10 shrink-0 bg-surface/95" style={{ width: larguraDoEixo }} />
        {colunas.map((p, i) =>
          aoIsolar ? (
            <button
              key={p.id}
              type="button"
              onClick={() => aoIsolar(p.id)}
              aria-label={`Ver só ${p.nome}`}
              className={`flex min-w-0 flex-1 items-center px-1.5 text-left active:bg-black/5 ${classeDaColuna(i)}`}
            >
              <span className="truncate text-xs font-semibold">{nomeAbreviado(p.nome)}</span>
            </button>
          ) : (
            <div key={p.id} className={`flex min-w-0 flex-1 items-center px-3 ${classeDaColuna(i)}`} title={p.especialidade ? `${p.nome} · ${p.especialidade}` : p.nome}>
              <span className="truncate text-[13px] font-semibold">{nomeAbreviado(p.nome)}</span>
            </div>
          ),
        )}
        {colunas.length === 0 && <div className="flex flex-1 items-center px-4 text-sm text-muted">Nenhum profissional selecionado.</div>}
      </div>

      {dias.map((dia) => (
        <Dia
          key={dia}
          dia={dia}
          ehHoje={dia === hoje}
          modo={modo}
          px={px}
          segmentos={segmentosPorDia.get(dia) ?? []}
          colunas={colunas}
          porColuna={porColuna}
          total={visiveis.filter((a) => a.data === dia && a.status !== "desmarcado").length}
          aoExpandir={(s) => aoExpandir(dia, s)}
          aoAbrir={aoAbrir}
          sufixoUrl={sufixoUrl}
          ampliada={ampliada}
          especiais={especiais[dia]}
          aoCriarEm={aoCriarEm}
          comemoracoes={comemoracoes[dia]}
          celular={celular}
        />
      ))}
    </div>
  );
}

type DiaProps = {
  dia: string;
  ehHoje: boolean;
  modo: Modo;
  px: number;
  segmentos: Segmento[];
  colunas: ProfissionalAgenda[];
  porColuna: Map<string, Posicionado[]>;
  total: number;
  aoExpandir: (s: Segmento) => void;
  aoAbrir: (id: string) => void;
  sufixoUrl: string;
  ampliada: boolean;
  especiais: DiaEspecial[] | undefined;
  aoCriarEm: (novo: NovoNoHorario) => void;
  /** Divergências (importado × app) por coluna "dia|profissional". */
  /** Datas comemorativas do dia (estrela no cabeçalho). */
  comemoracoes: string[] | undefined;
  celular: boolean;
};

function Dia({ dia, ehHoje, modo, px, segmentos, colunas, porColuna, total, aoExpandir, aoAbrir, sufixoUrl, ampliada, especiais, aoCriarEm, comemoracoes, celular }: DiaProps) {
  const altura = segmentos.reduce((soma, s) => soma + alturaDoSegmento(s, px), 0);
  const titulo = celular ? `${nomeCurtoDoDia(dia)}, ${diaDoMes(dia)} ${nomeCurtoDoMes(dia)}` : nomeLongoDoDia(dia);
  const larguraDoEixo = celular ? CELULAR.eixo : LARGURA_EIXO;

  return (
    <section aria-label={dia} className="snap-start border-b border-black/[0.06] last:border-b-0" style={{ scrollMarginTop: ALTURA_CABECALHO_PROF }}>
      <div
        className="sticky z-20 flex items-center border-b border-black/[0.04] bg-surface/95 backdrop-blur"
        style={{ top: ALTURA_CABECALHO_PROF, height: ALTURA_CABECALHO_DIA, background: fundoDoCabecalho(especiais) }}
      >
        <div className="sticky left-0 flex min-w-0 items-center gap-2 px-3">
          <span className={`size-2 rounded-full ${ehHoje ? "bg-accent" : "bg-black/15"}`} aria-hidden />
          {modo === "semana" ? (
            <Link href={`/agenda?dia=${dia}${sufixoUrl}`} className="text-[13px] font-semibold first-letter:uppercase hover:text-accent" title="Abrir só este dia">
              {titulo}
            </Link>
          ) : (
            <span className="text-[13px] font-semibold first-letter:uppercase">{titulo}</span>
          )}
          {ehHoje && <span className="rounded-full bg-accent px-1.5 py-px text-[10px] font-medium text-white">Hoje</span>}
          <EtiquetaDiaEspecial dias={especiais} />
          <EtiquetaComemoracao nomes={comemoracoes} />
          <span className="whitespace-nowrap text-xs text-muted">
            {total} {celular ? "atend." : `atendimento${total === 1 ? "" : "s"}`}
          </span>
        </div>
      </div>

      <div className="flex" style={{ height: altura }}>
        {/* Horários */}
        <div className="sticky left-0 z-10 shrink-0 bg-surface" style={{ width: larguraDoEixo }}>
          {segmentos.map((s, i) =>
            s.compacto ? (
              <button
                key={s.inicio}
                type="button"
                onClick={() => aoExpandir(s)}
                title={`Sem atendimentos das ${formatarHora(s.inicio)} às ${formatarHora(s.fim)}. Clique para expandir.`}
                className={`block w-full text-right text-[10px] leading-none text-muted/70 hover:text-accent ${celular ? "pr-1" : "pr-2"}`}
                style={{ height: alturaDoSegmento(s, px) }}
              >
                ⋯
              </button>
            ) : (
              <div key={s.inicio} className="relative" style={{ height: alturaDoSegmento(s, px) }}>
                <span className={`absolute tabular-nums text-muted ${celular ? "right-1 text-[10px]" : "right-2 text-[11px]"} ${i === 0 || segmentos[i - 1].compacto ? "top-1" : "-top-2"}`}>
                  {rotuloDaHora(s.inicio, celular)}
                </span>
                {/* Na ampliada há altura para marcar também a meia hora (no celular não cabe). */}
                {ampliada && !celular && (
                  <span className="absolute top-1/2 right-2 -translate-y-1/2 text-[10px] tabular-nums text-muted/60">{formatarHora(s.inicio + 30)}</span>
                )}
              </div>
            ),
          )}
        </div>

        {/* Colunas dos profissionais */}
        <div className="relative flex-1">
          <LinhasDeFundo segmentos={segmentos} px={px} aoExpandir={aoExpandir} ampliada={ampliada} />
          <FundoSemExpediente dias={especiais} />
          <div className="pointer-events-none absolute inset-0 flex">
            {colunas.map((p, i) => (
              <ColunaClicavel
                key={p.id}
                dia={dia}
                profissionalId={p.id}
                segmentos={segmentos}
                px={px}
                aoExpandir={aoExpandir}
                aoCriar={aoCriarEm}
                className={`relative min-w-0 flex-1 ${celular ? "px-0.5" : "px-1"} ${classeDaColuna(i)}`}
              >
                <div className="relative h-full">
                  {(porColuna.get(`${dia}|${p.id}`) ?? []).map((a, _, lista) => {
                    const grupo = grupoDoCard(a, lista);
                    return (
                    <Card
                      key={a.id}
                      atendimento={a}
                      grupo={grupo}
                      topoDoGrupo={posicaoY(grupo.inicio, segmentos, px)}
                      alturaDoGrupo={posicaoY(grupo.fim, segmentos, px) - posicaoY(grupo.inicio, segmentos, px)}
                      modo={modo}
                      top={posicaoY(a.inicio, segmentos, px)}
                      altura={posicaoY(a.fim, segmentos, px) - posicaoY(a.inicio, segmentos, px)}
                      ampliada={ampliada}
                      celular={celular}
                      profissionalId={p.id}
                      aoAbrir={() => aoAbrir(a.id)}
                    />
                    );
                  })}
                </div>
              </ColunaClicavel>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/** Linha suave em cada hora e pontilhada a cada 15 min; faixas vazias viram um separador clicável. */
type LinhasProps = { segmentos: Segmento[]; px: number; aoExpandir: (s: Segmento) => void; ampliada: boolean };

function LinhasDeFundo({ segmentos, px, aoExpandir, ampliada }: LinhasProps) {
  return (
    <div className="absolute inset-0">
      {segmentos.map((s, i) =>
        s.compacto ? (
          <button
            key={s.inicio}
            type="button"
            onClick={() => aoExpandir(s)}
            className="group flex w-full items-center gap-3 px-3 text-[11px] text-muted/80 hover:text-accent"
            style={{ height: alturaDoSegmento(s, px) }}
          >
            <span className="h-px flex-1 border-t border-dashed border-black/10 group-hover:border-accent/40" />
            {segmentos.length === 1 ? "Sem atendimentos" : `${formatarHora(s.inicio)} – ${formatarHora(s.fim)} livre`}
            <span className="h-px flex-1 border-t border-dashed border-black/10 group-hover:border-accent/40" />
          </button>
        ) : (
          <div
            key={s.inicio}
            className={i > 0 ? "border-t border-[var(--grid-hour)]" : ""}
            style={{ height: alturaDoSegmento(s, px), backgroundImage: ampliada ? FUNDO_DA_HORA_AMPLIADA : FUNDO_DA_HORA }}
          />
        ),
      )}
    </div>
  );
}

type CardProps = {
  atendimento: Posicionado;
  modo: Modo;
  top: number;
  altura: number;
  ampliada: boolean;
  celular: boolean;
  /** Os do mesmo horário na coluna; sem espaço lado a lado, viram um card só. */
  grupo: GrupoDoCard;
  topoDoGrupo: number;
  alturaDoGrupo: number;
  /** Coluna em que este card está (de onde sai, se arrastado). */
  profissionalId: string;
  aoAbrir: () => void;
};

function Card({ atendimento: a, modo, top, altura, ampliada, celular, grupo, topoDoGrupo, alturaDoGrupo, profissionalId, aoAbrir }: CardProps) {
  const { estado: arraste, iniciar, cliqueSuprimido } = useArraste();
  const sendoArrastado = arraste?.ativo && arraste.atendimento.id === a.id;
  const cor = corDoCard(a);
  const desmarcado = a.status === "desmarcado";
  const botao = useRef<HTMLButtonElement>(null);
  const larguraMinima = celular ? CELULAR.cardMin : CARD.min;
  // Sem espaço lado a lado, os do mesmo horário viram um card só (o da frente), que ocupa a
  // janela de todos e leva o selo "+N"; os outros ficam ocultos por baixo.
  const junto = useEmCascata(botao, a.faixas, larguraMinima) && grupo.quantidade > 1;
  const oculto = junto && !grupo.frente;
  const descricao = junto && grupo.frente ? `${descricaoDoAtendimento(a)} · ${grupo.descricao}` : descricaoDoAtendimento(a);
  // O monte: o da frente perde um pouco da direita e da base, onde aparece o de trás.
  const monte = junto ? (celular ? DESLOCAMENTO_DO_MONTE - 1 : DESLOCAMENTO_DO_MONTE) : 0;
  const alturaCard = junto ? Math.max(alturaDoGrupo, ALTURA_MINIMA_DO_MONTE) - 3 - monte : Math.max(altura - 3, 14);
  const selo = junto ? grupo.quantidade : 1;
  // Quanto cabe no card, conforme a altura. No monte, a última linha é "+N atendimentos".
  const linhas = alturaCard >= 50 ? 3 : alturaCard >= (junto ? 28 : 34) ? 2 : 1;
  const linhaDoMonte = junto && linhas >= 2;
  const geometria = junto ? geometriaDoCard(0, 1, larguraMinima, CARD.max) : geometriaDoCard(a.faixa, a.faixas, larguraMinima, CARD.max);
  const conjunto = a.profissionalIds.length > 1;
  const icones = (a.pendente || !!a.guia || conjunto || selo > 1) && (
    <span className="flex shrink-0 items-center gap-1">
      {/* Atendimento conjunto: mais de um profissional (o card aparece em cada coluna). */}
      {conjunto && (
        <span className="rounded-full bg-black/10 px-1.5 text-[10px] leading-4 font-semibold" aria-hidden>
          +{a.profissionalIds.length - 1}
        </span>
      )}
      {selo > 1 && !linhaDoMonte && <SeloSobrepostos quantidade={selo} />}
      {a.guia && <IconeGuia situacao={a.guia} tamanho={celular ? 12 : ampliada ? 16 : 14} />}
      {a.pendente &&
        (celular ? (
          <span data-pendente title="Já terminou e ainda não tem registro" className="size-2 rounded-full bg-amber-500" aria-hidden />
        ) : (
          <span data-pendente title="Já terminou e ainda não tem registro" className="flex size-4 items-center justify-center rounded-full bg-amber-500 text-[11px] leading-none font-bold text-white" aria-hidden>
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
      className={`@container absolute overflow-hidden rounded-xl ${oculto ? "pointer-events-none invisible" : "pointer-events-auto"} text-left text-foreground ring-1 ring-black/[0.04] transition hover:z-10 hover:-translate-y-px hover:shadow-md focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
        a.esmaecido ? "opacity-25 grayscale" : desmarcado ? "opacity-50" : sendoArrastado ? "opacity-30" : ""
      } ${a.status === "faltou" ? "ring-2 ring-[var(--danger)]" : a.pendente ? "ring-2 ring-amber-500" : ""} ${a.rascunho ? MARCA_DO_RASCUNHO : ""}`}
      data-rascunho={a.rascunho}
      data-esmaecido={a.esmaecido ? "" : undefined}
      style={{
        top: (junto ? topoDoGrupo : top) + 1.5,
        height: alturaCard,
        left: geometria.left,
        width: junto ? `calc(${geometria.width} - ${monte}px)` : geometria.width,
        background: fundoDoCard(cor),
        // Pela variável da sombra, para não apagar o contorno (ring) do card.
        ...(junto && { ["--tw-shadow" as string]: cardDeTras(grupo.corDeTras, monte) }),
      }}
    >
      <span className="absolute inset-y-1 left-1 w-1 rounded-full" style={{ background: cor }} aria-hidden />
      {/* Ícones (conjunto, sobrepostos, guia, pendente) na linha do horário, à direita; num
          card de uma linha só, no fim da linha do nome. Nada fica por cima do nome. */}
      <span className={`flex h-full flex-col justify-center gap-px ${celular ? "pr-1 pl-2.5" : "pr-2 pl-3.5"} leading-tight`}>
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={`min-w-0 flex-1 truncate font-semibold ${celular ? "text-xs" : ampliada ? "text-[15px]" : modo === "dia" ? "text-sm" : "text-[13px]"} ${desmarcado ? "line-through" : ""}`}>
            {a.aniversario && (
              <span className="mr-1 inline-block align-[-2px] text-pink-600" title="Aniversário hoje" data-aniversario>
                <IconeBolo tamanho={13} />
              </span>
            )}
            {a.paciente ?? "Sem paciente"}
          </span>
          {linhas === 1 && icones}
        </span>
        {(junto ? linhas >= 3 : linhas >= 2) && (
          <span className="flex min-w-0 items-center gap-1.5">
            <span className={`min-w-0 flex-1 truncate tabular-nums text-muted ${ampliada ? "text-xs" : "text-[11px]"}`}>
              {horarioDoAtendimento(junto ? { ...a, inicio: grupo.inicio, fim: grupo.fim } : a)}
              {a.status === "atendido" && <span className="text-accent"> · ✓ atendido</span>}
            </span>
            {!junto && icones}
          </span>
        )}
        {linhaDoMonte && (
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="flex min-w-0 flex-1">
              <SeloSobrepostos quantidade={selo} extenso />
            </span>
            {icones}
          </span>
        )}
        {linhas >= 3 && !junto && (
          <span className={`truncate text-muted ${ampliada ? "text-xs" : "text-[11px]"}`}>{[a.plano?.nome, a.tipo].filter(Boolean).join(" · ")}</span>
        )}
      </span>
    </button>
  );
}
