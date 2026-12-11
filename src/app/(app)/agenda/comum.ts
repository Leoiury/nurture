// Peças compartilhadas pelas visões da agenda.

import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";
import type { AtendimentoAgenda } from "@/lib/agenda/dados";
import type { Filtros, ModoDoFiltro } from "@/lib/agenda/filtros";
import { ROTULO_SITUACAO } from "@/lib/agenda/guias";
import { distribuirEmFaixas, type Faixa } from "@/lib/agenda/layout";
import { CHAVE_FOCO } from "@/lib/agenda/preferencias";
import { formatarHora } from "@/lib/agenda/tempo";

export type Posicionado = AtendimentoAgenda & Faixa;

/** Faixa de horário sempre considerada no dia, mesmo sem atendimentos. */
export const HORARIO_PADRAO = { inicio: 8 * 60, fim: 18 * 60 };

const COR_SEM_PLANO = "#9ca3af";

/** Cor do card: a do status (perfil profissional); senão, a do tipo, se ele tiver (ex.: Temporário); senão, a do plano. */
export function corDoCard(a: AtendimentoAgenda): string {
  return a.corDoStatus ?? a.corDoTipo ?? a.plano?.cor ?? COR_SEM_PLANO;
}

/**
 * Limites das colunas dos profissionais: faixas alternadas bem leves e uma linha
 * fina entre elas. Translúcido, para as linhas de hora e o fundo de feriado
 * continuarem aparecendo. O mesmo índice no cabeçalho e no corpo mantém o alinhamento.
 */
export function classeDaColuna(indice: number): string {
  return `${indice % 2 === 1 ? "bg-black/[0.025]" : ""} ${indice > 0 ? "border-l border-black/[0.07]" : ""}`;
}

/** Fundo suave do card, derivado da cor do plano. */
export function fundoDoCard(cor: string): string {
  return `color-mix(in srgb, ${cor} 26%, white)`;
}

const PARTICULAS = new Set(["da", "de", "do", "das", "dos", "e"]);

/** "Júlia Palaoro Tesk" → "Júlia P."; "Jesebel da Silva" → "Jesebel S." */
export function nomeAbreviado(nome: string): string {
  const [primeiro, ...resto] = nome.trim().split(/\s+/);
  const sobrenome = resto.find((p) => !PARTICULAS.has(p.toLowerCase()));
  return sobrenome ? `${primeiro} ${sobrenome[0].toUpperCase()}.` : primeiro;
}

export function horarioDoAtendimento(a: AtendimentoAgenda): string {
  return `${formatarHora(a.inicio)} – ${formatarHora(a.fim)}`;
}

/** Texto completo do atendimento (tooltip e leitor de tela), com todos os profissionais. */
export function descricaoDoAtendimento(a: AtendimentoAgenda): string {
  return [horarioDoAtendimento(a), a.paciente ?? "Sem paciente", a.profissionalNomes.join(" + "), a.plano?.nome, a.tipo, a.status, a.guia && ROTULO_SITUACAO[a.guia], a.pendente && "sem registro"]
    .filter(Boolean)
    .join(" · ");
}

/** Atendimentos agrupados por "dia|profissional", já distribuídos em faixas paralelas. */
export function agruparPorColuna(atendimentos: AtendimentoAgenda[]): Map<string, Posicionado[]> {
  const grupos = new Map<string, AtendimentoAgenda[]>();
  // Atendimento com vários profissionais entra na coluna de cada um.
  for (const a of atendimentos) {
    for (const profissionalId of a.profissionalIds) {
      const chave = `${a.data}|${profissionalId}`;
      grupos.set(chave, [...(grupos.get(chave) ?? []), a]);
    }
  }
  const resultado = new Map<string, Posicionado[]>();
  for (const [chave, itens] of grupos) {
    const faixas = distribuirEmFaixas(itens);
    resultado.set(chave, itens.map((a, i) => ({ ...a, ...faixas[i] })));
  }
  return resultado;
}

/** Expande segmentos compactos: guarda "escopo|minutoDaHora" (escopo = dia, ou "*" para todos). */
export function horasExpandidas(expandidos: Set<string>, escopo: string): Set<number> {
  return new Set([...expandidos].filter((k) => k.startsWith(`${escopo}|`)).map((k) => Number(k.split("|")[1])));
}

// Escala vertical -------------------------------------------------------------------

const QUARTOS_NO_EXPEDIENTE = (HORARIO_PADRAO.fim - HORARIO_PADRAO.inicio) / 15;

/**
 * Pixels por 15 min para que o expediente (08–18) caiba na altura disponível.
 * Com zoom no navegador a altura em px diminui e a escala acompanha, até o mínimo
 * legível; abaixo dele a grade passa a rolar.
 */
export function escalaParaCaber(alturaDisponivel: number | null, limites: { padrao: number; min: number; max: number }): number {
  if (!alturaDisponivel) return limites.padrao;
  const ideal = Math.floor((alturaDisponivel / QUARTOS_NO_EXPEDIENTE) * 2) / 2;
  return Math.min(limites.max, Math.max(limites.min, ideal));
}

/** Altura interna de um elemento, atualizada quando ele muda de tamanho (janela, zoom). */
export function useAlturaDoElemento(ref: RefObject<HTMLElement | null>): number | null {
  const [altura, setAltura] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observador = new ResizeObserver(([entrada]) => setAltura(entrada.contentRect.height));
    observador.observe(el);
    return () => observador.disconnect();
  }, [ref]);
  return altura;
}

// Grade e cards --------------------------------------------------------------------

/** Fundo de um segmento de 1 hora: linha fina na meia hora (a linha da hora é a borda superior). */
export const FUNDO_DA_HORA =
  "linear-gradient(to bottom, transparent calc(50% - 0.5px), var(--grid-half-hour) calc(50% - 0.5px), var(--grid-half-hour) calc(50% + 0.5px), transparent calc(50% + 0.5px))";

/** Visão ampliada: além da meia hora, linhas bem suaves a cada 15 min para medir o tempo livre. */
export const FUNDO_DA_HORA_AMPLIADA = [
  "linear-gradient(to bottom, transparent calc(25% - 0.5px), var(--grid-quarter-hour) calc(25% - 0.5px), var(--grid-quarter-hour) calc(25% + 0.5px), transparent calc(25% + 0.5px))",
  FUNDO_DA_HORA,
  "linear-gradient(to bottom, transparent calc(75% - 0.5px), var(--grid-quarter-hour) calc(75% - 0.5px), var(--grid-quarter-hour) calc(75% + 0.5px), transparent calc(75% + 0.5px))",
].join(", ");

/**
 * Posição horizontal de um card na coluna, com largura mínima e máxima.
 * Paralelos dividem a coluna; se não couberem na largura mínima, ficam em
 * um card só (ver sobrepostos.tsx) em vez de virarem tiras ilegíveis.
 */
export function geometriaDoCard(faixa: number, faixas: number, min: number, max: number): { left: string; width: string } {
  if (faixas === 1) return { left: "0px", width: `min(100%, ${max}px)` };
  const largura = `clamp(${min}px, calc(100% / ${faixas} - 2px), ${max}px)`;
  return { width: largura, left: `min(calc(${faixa} * (${largura} + 2px)), calc(100% - ${largura}))` };
}

// Modo foco --------------------------------------------------------------------------
// Esconde o cabeçalho do app (via atributo no <html>) e fica lembrado neste navegador.

const EVENTO_FOCO = "nurture:foco";
let focoEmMemoria = false; // se o armazenamento do navegador estiver bloqueado

function lerFoco(): boolean {
  try {
    return localStorage.getItem(CHAVE_FOCO) === "1";
  } catch {
    return focoEmMemoria;
  }
}

function assinarFoco(aoMudar: () => void) {
  window.addEventListener(EVENTO_FOCO, aoMudar);
  return () => window.removeEventListener(EVENTO_FOCO, aoMudar);
}

export function useModoFoco(): [boolean, (ativo: boolean) => void] {
  const foco = useSyncExternalStore(assinarFoco, lerFoco, () => false);

  // Só aplica: na hidratação o valor começa em false (o do servidor) e não pode
  // desfazer o que o script do <head> já marcou. Desligar é feito em definir().
  useEffect(() => {
    if (foco) document.documentElement.setAttribute("data-foco", "");
  }, [foco]);

  // Fora da agenda o cabeçalho volta a aparecer.
  useEffect(() => () => document.documentElement.removeAttribute("data-foco"), []);

  function definir(ativo: boolean) {
    focoEmMemoria = ativo;
    document.documentElement.toggleAttribute("data-foco", ativo);
    try {
      localStorage.setItem(CHAVE_FOCO, ativo ? "1" : "0");
    } catch {
      // armazenamento indisponível: vale só enquanto a página estiver aberta
    }
    window.dispatchEvent(new Event(EVENTO_FOCO));
  }

  return [foco, definir];
}

/** Card que difere da agenda real (planejamento): contorno tracejado âmbar. */
export const MARCA_DO_RASCUNHO = "outline-2 outline-dashed -outline-offset-2 outline-amber-500";

/** Cor dos cards na agenda completa: pelo plano (padrão) ou pelo status. */
export type CorPor = "plano" | "status";

const CHAVE_COR_POR = "nurture:agenda:cor-por";
const EVENTO_COR_POR = "nurture:cor-por";
let corPorEmMemoria: CorPor = "plano";

function lerCorPor(): CorPor {
  try {
    return localStorage.getItem(CHAVE_COR_POR) === "status" ? "status" : "plano";
  } catch {
    return corPorEmMemoria;
  }
}

function assinarCorPor(aoMudar: () => void) {
  window.addEventListener(EVENTO_COR_POR, aoMudar);
  return () => window.removeEventListener(EVENTO_COR_POR, aoMudar);
}

/** A escolha fica no navegador (vale ao recarregar e ao trocar de semana). */
export function useCorPor(): [CorPor, (v: CorPor) => void] {
  const corPor = useSyncExternalStore(assinarCorPor, lerCorPor, () => "plano" as CorPor);
  function definir(v: CorPor) {
    corPorEmMemoria = v;
    try {
      localStorage.setItem(CHAVE_COR_POR, v);
    } catch {
      // armazenamento indisponível: vale só enquanto a página estiver aberta
    }
    window.dispatchEvent(new Event(EVENTO_COR_POR));
  }
  return [corPor, definir];
}

/**
 * Escolhas da agenda que valem enquanto o app estiver aberto: colunas mostradas ou
 * escondidas à mão e filtros avançados. Sobrevivem à troca de semana, dia e visão (a
 * agenda é recriada a cada período); zeram ao recarregar a página ou trocar de usuário.
 * Só em memória: nada fica salvo no navegador.
 */
export type EscolhasDaSessao = {
  /** Colunas que o usuário mostrou (true) ou escondeu (false); as outras seguem o padrão. */
  colunas: Record<string, boolean>;
  filtros: Filtros;
  modoDoFiltro: ModoDoFiltro;
  ajustarAgenda: boolean;
};

let escolhasDaSessao: { dono: string; valor: EscolhasDaSessao } | null = null;

export function lerEscolhasDaSessao(dono: string): EscolhasDaSessao | null {
  return escolhasDaSessao?.dono === dono ? escolhasDaSessao.valor : null;
}

export function guardarEscolhasDaSessao(dono: string, valor: EscolhasDaSessao) {
  escolhasDaSessao = { dono, valor };
}

// Mostrar desmarcados (ADM e recepção) ------------------------------------------------
// Lembrado neste navegador. O calendário do profissional não usa: lá eles aparecem sempre de início.

const CHAVE_DESMARCADOS = "nurture:agenda:mostrar-desmarcados";
const EVENTO_DESMARCADOS = "nurture:mostrar-desmarcados";
let desmarcadosEmMemoria = false;

function lerDesmarcados(): boolean {
  try {
    return localStorage.getItem(CHAVE_DESMARCADOS) === "1";
  } catch {
    return desmarcadosEmMemoria;
  }
}

function assinarDesmarcados(aoMudar: () => void) {
  window.addEventListener(EVENTO_DESMARCADOS, aoMudar);
  return () => window.removeEventListener(EVENTO_DESMARCADOS, aoMudar);
}

export function useMostrarDesmarcados(): [boolean, (v: boolean) => void] {
  const mostrar = useSyncExternalStore(assinarDesmarcados, lerDesmarcados, () => false);
  function definir(v: boolean) {
    desmarcadosEmMemoria = v;
    try {
      localStorage.setItem(CHAVE_DESMARCADOS, v ? "1" : "0");
    } catch {
      // armazenamento indisponível: vale só enquanto a página estiver aberta
    }
    window.dispatchEvent(new Event(EVENTO_DESMARCADOS));
  }
  return [mostrar, definir];
}

// Celular ----------------------------------------------------------------------------
// Mesma largura do "sm" do Tailwind: abaixo dela, a agenda usa medidas compactas.

const CONSULTA_CELULAR = "(max-width: 639px)";

function assinarCelular(aoMudar: () => void) {
  const consulta = window.matchMedia(CONSULTA_CELULAR);
  consulta.addEventListener("change", aoMudar);
  return () => consulta.removeEventListener("change", aoMudar);
}

/** Tela de celular (no servidor e na hidratação, false). */
export function useCelular(): boolean {
  return useSyncExternalStore(assinarCelular, () => window.matchMedia(CONSULTA_CELULAR).matches, () => false);
}

/** Rótulo do eixo de horários: "08:00" no computador, "8h" no celular. */
export function rotuloDaHora(minutos: number, celular: boolean): string {
  return celular && minutos % 60 === 0 ? `${minutos / 60}h` : formatarHora(minutos);
}
