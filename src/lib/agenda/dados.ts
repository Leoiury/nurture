import "server-only";
import { semValores as semValoresParaMim } from "@/lib/auth/usuario";
import type { Database } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import { escalaDasJornadas, escalaNaData, type EscalasDoProfissional, type Intervalo } from "./escala";
import { diasEspeciais, type DiaEspecial } from "./feriados";
import { situacaoDaGuia, type SituacaoDaGuia } from "./guias";
import { ANTECEDENCIA_DIAS, aniversarios, comemoracoes, type Aniversario, type Comemoracao } from "./lembretes";
import { mapearPeriodo, type MapaDoPeriodo } from "./ocupacao";
import { ATENDIMENTOS_SEM_VALOR } from "./sem-valor";
import { inicioDoDiaISO, partesNoFuso, somarDias } from "./tempo";

export type Status = Database["public"]["Enums"]["status_atendimento"];

export type ProfissionalAgenda = {
  id: string;
  nome: string;
  especialidade: string | null;
};

export type AtendimentoAgenda = {
  id: string;
  /** Um ou mais profissionais: o card aparece na coluna de cada um. */
  profissionalIds: string[];
  profissionalNomes: string[];
  data: string; // AAAA-MM-DD no fuso da clínica
  inicio: number; // minutos desde 00:00
  fim: number;
  status: Status;
  paciente: string | null;
  plano: { nome: string; cor: string } | null;
  /** Perfil profissional: a cor do card vem do status, no lugar da do plano. */
  corDoStatus?: string;
  tipo: string | null;
  recorrenciaId: string | null;
  pacienteId: string | null;
  tipoId: string | null;
  /** Cor própria do tipo (ex.: Temporário): no card, vale no lugar da cor do plano. */
  corDoTipo?: string | null;
  /** Área do tipo (valor do plano por área; "segmento" nos ajustes em massa). */
  area: string | null;
  /** Nível do cadastro do paciente (filtro "cadastro incompleto"). */
  nivelCadastral?: "completo" | "falta_informacao" | "critico" | null;
  /** Não passa nos filtros avançados (modo "esmaecer"): o card fica apagado. */
  esmaecido?: boolean;
  /** Veio da importação do sistema anterior (tem id_legado). */
  importado: boolean;
  /** Sem valor definido (filtro "sem valor"). */
  semValor?: boolean;
  /** Guia do convênio: verde, amarela (perto do fim) ou vermelha (o plano exige e não tem). */
  guia?: SituacaoDaGuia | null;
  /** O paciente faz aniversário no dia do atendimento (bolo no card). */
  aniversario?: boolean;
  /** Calendário pessoal: já terminou e ninguém registrou se aconteceu (ícone "!"). */
  pendente?: boolean;
  /** Só no planejamento: como o atendimento difere da agenda real. */
  rascunho?: "novo" | "alterado" | "desmarcado";
};

/**
 * Logo após o login, o banco às vezes recusa o token recém-emitido como "emitido no
 * futuro" (PGRST303): os relógios do serviço de login e do banco diferem em ~1 s.
 * Uma única nova tentativa, um instante depois, resolve.
 */
async function comNovaTentativa<T extends { error: { code?: string } | null }>(consulta: () => PromiseLike<T>): Promise<T> {
  const resultado = await consulta();
  if (resultado.error?.code !== "PGRST303") return resultado;
  await new Promise((resolver) => setTimeout(resolver, 1000));
  return consulta();
}

/**
 * Feriados (nacionais + cadastrados) e recessos da clínica entre as datas, por dia.
 * Ausências por profissional (profissional_id preenchido) ficam para a próxima sprint.
 */
export async function carregarDiasEspeciais(primeiroDia: string, ultimoDia: string): Promise<Record<string, DiaEspecial[]>> {
  const supabase = await createClient();
  const { data, error } = await comNovaTentativa(() =>
    supabase
      .from("feriados")
      .select("nome, tipo, data_inicio, data_fim")
      .is("profissional_id", null)
      .lte("data_inicio", ultimoDia)
      .gte("data_fim", primeiroDia),
  );
  if (error) throw error;
  return Object.fromEntries(diasEspeciais(primeiroDia, ultimoDia, data));
}

const SELECAO_DA_AGENDA =
  "id, id_legado, paciente_id, tipo_id, inicio, fim, status, valor, recorrencia_id, profissionais:atendimento_profissionais(profissional:profissionais(id, nome)), paciente:pacientes(nome, nivel_cadastral), plano:planos(nome, cor, exige_guia), tipo:tipos_atendimento(nome, area, cor)";

// A mesma seleção sem valores, para o profissional e a recepção.
const SELECAO_DA_AGENDA_SEM_VALOR =
  "id, id_legado, paciente_id, tipo_id, inicio, fim, status, recorrencia_id, profissionais:atendimento_profissionais(profissional:profissionais(id, nome)), paciente:pacientes(nome, nivel_cadastral), plano:planos_equipe(nome, cor, exige_guia), tipo:tipos_atendimento(nome, area, cor)" as typeof SELECAO_DA_AGENDA;

type LinhaDaAgenda = {
  id: string;
  inicio: string;
  fim: string;
  status: Status;
  recorrencia_id: string | null;
  id_legado: number | null;
  paciente_id: string | null;
  tipo_id: string | null;
  profissionais: { profissional: { id: string; nome: string } }[];
  paciente: { nome: string; nivel_cadastral: "completo" | "falta_informacao" | "critico" } | null;
  plano: { nome: string; cor: string; exige_guia: boolean } | null;
  tipo: { nome: string; area: string | null; cor: string | null } | null;
  valor: number | null;
};

function paraAgenda(a: LinhaDaAgenda): AtendimentoAgenda {
  const inicio = partesNoFuso(a.inicio);
  const fim = partesNoFuso(a.fim);
  return {
    id: a.id,
    profissionalIds: a.profissionais.map((p) => p.profissional.id),
    profissionalNomes: a.profissionais.map((p) => p.profissional.nome),
    data: inicio.data,
    inicio: inicio.minutos,
    // Atendimento que atravessa a meia-noite é cortado no fim do dia.
    fim: fim.data === inicio.data ? fim.minutos : 24 * 60,
    status: a.status,
    paciente: a.paciente?.nome ?? null,
    nivelCadastral: a.paciente?.nivel_cadastral ?? null,
    plano: a.plano && { nome: a.plano.nome, cor: a.plano.cor },
    tipo: a.tipo?.nome ?? null,
    recorrenciaId: a.recorrencia_id,
    pacienteId: a.paciente_id,
    tipoId: a.tipo_id,
    corDoTipo: a.tipo?.cor ?? null,
    area: a.tipo?.area ?? null,
    importado: a.id_legado !== null,
    // Na visão sem valores, o campo nem vem: o filtro "sem valor" não se aplica.
    semValor: a.valor === null,
  };
}

/** Situação da guia de cada atendimento (cobertura calculada no banco, pelo saldo do paciente). */
async function comGuias(linhas: LinhaDaAgenda[]): Promise<AtendimentoAgenda[]> {
  const pacientes = [...new Set(linhas.map((a) => a.paciente_id).filter((p): p is string => !!p))];
  const cobertura = new Map<string, { posicao: number; quantidade: number; renovada: boolean }>();
  const supabase = await createClient();
  // Em lotes: a lista de pacientes vai na URL.
  for (let i = 0; i < pacientes.length; i += 150) {
    const { data, error } = await supabase
      .from("guias_dos_atendimentos")
      .select("atendimento_id, posicao, quantidade, renovada")
      .in("paciente_id", pacientes.slice(i, i + 150));
    if (error) throw error;
    for (const c of data) cobertura.set(c.atendimento_id!, { posicao: c.posicao!, quantidade: c.quantidade!, renovada: c.renovada! });
  }
  return linhas.map((a) => {
    const guia = situacaoDaGuia(cobertura.get(a.id) ?? null, a.plano?.exige_guia ?? false, a.status);
    return guia ? { ...paraAgenda(a), guia } : paraAgenda(a);
  });
}

/** Profissionais ativos, atendimentos e dias especiais entre as datas (inclusive). */
export async function carregarAgenda(primeiroDia: string, ultimoDia: string) {
  const supabase = await createClient();
  const semValores = await semValoresParaMim();

  const [profissionais, atendimentos, especiais] = await Promise.all([
    comNovaTentativa(() => supabase.from("profissionais").select("id, nome, especialidade").eq("ativo", true).order("nome")),
    comNovaTentativa(() =>
      supabase
        .from(semValores ? ATENDIMENTOS_SEM_VALOR : "atendimentos")
        .select(semValores ? SELECAO_DA_AGENDA_SEM_VALOR : SELECAO_DA_AGENDA)
        .is("excluido_em", null)
        .gte("inicio", inicioDoDiaISO(primeiroDia))
        .lt("inicio", inicioDoDiaISO(somarDias(ultimoDia, 1)))
        .order("inicio"),
    ),
    carregarDiasEspeciais(primeiroDia, ultimoDia),
  ]);
  if (profissionais.error) throw profissionais.error;
  if (atendimentos.error) throw atendimentos.error;

  return {
    especiais,
    profissionais: profissionais.data satisfies ProfissionalAgenda[],
    atendimentos: await comGuias(atendimentos.data),
  };
}

/**
 * Atendimentos citados por um planejamento que podem estar fora do período
 * exibido: os próprios e, para alterações em série, os demais da mesma série
 * (movidos de outra semana, eles podem cair na semana exibida).
 */
export async function carregarAtendimentosCitados(ids: string[]): Promise<AtendimentoAgenda[]> {
  if (ids.length === 0) return [];
  const supabase = await createClient();
  const semValor = await semValoresParaMim();
  const citados = await supabase.from(semValor ? ATENDIMENTOS_SEM_VALOR : "atendimentos").select("recorrencia_id").in("id", ids);
  if (citados.error) throw citados.error;
  const series = [...new Set(citados.data.map((c) => c.recorrencia_id).filter((r): r is string => !!r))];
  const filtro = series.length ? `id.in.(${ids.join(",")}),recorrencia_id.in.(${series.join(",")})` : `id.in.(${ids.join(",")})`;
  const { data, error } = await supabase
    .from(semValor ? ATENDIMENTOS_SEM_VALOR : "atendimentos")
    .select(semValor ? SELECAO_DA_AGENDA_SEM_VALOR : SELECAO_DA_AGENDA)
    .is("excluido_em", null)
    .or(filtro);
  if (error) throw error;
  return comGuias(data);
}

/**
 * Junta os resultados de uma consulta feita em lotes de ids: a lista vai na URL, e com
 * muitos ids (centenas de profissionais) o servidor recusa ("URI too long").
 */
async function emLotes<T>(ids: string[], consultar: (lote: string[]) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const respostas = await Promise.all(Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => consultar(ids.slice(i * 100, i * 100 + 100))));
  return respostas.flatMap(({ data, error }) => {
    if (error) throw error;
    return data ?? [];
  });
}

/**
 * Escala de cada profissional: a semanal (null: sem escala cadastrada, vale o expediente
 * padrão) e as alterações temporárias (férias, outro horário num período).
 */
export async function carregarEscalas(profissionalIds: string[]): Promise<Map<string, EscalasDoProfissional>> {
  const escalas = new Map<string, EscalasDoProfissional>(profissionalIds.map((id) => [id, { semanal: null, temporarias: [] }]));
  if (profissionalIds.length === 0) return escalas;
  const supabase = await createClient();
  const [jornadas, temporarias] = await Promise.all([
    emLotes(profissionalIds, (lote) => supabase.from("jornadas").select("profissional_id, dia_semana, hora_inicio, hora_fim").in("profissional_id", lote)),
    emLotes(profissionalIds, (lote) => supabase.from("escalas_temporarias").select("id, profissional_id, data_inicio, data_fim, motivo, intervalos").in("profissional_id", lote).order("data_inicio")),
  ]);
  for (const id of profissionalIds) {
    escalas.set(id, {
      semanal: escalaDasJornadas(jornadas.filter((j) => j.profissional_id === id)),
      temporarias: temporarias
        .filter((t) => t.profissional_id === id)
        .map((t) => ({
          id: t.id,
          inicio: t.data_inicio,
          fim: t.data_fim,
          motivo: t.motivo,
          escala: escalaDasJornadas(t.intervalos as { dia_semana: number; hora_inicio: string; hora_fim: string }[]) ?? {},
        })),
    });
  }
  return escalas;
}

/**
 * Mapa de ocupação (escala, ocupado, livre, não otimizado) de cada profissional
 * entre as datas (inclusive), na agenda real.
 */
export async function carregarMapaDeOcupacao(profissionalIds: string[], primeiroDia: string, ultimoDia: string): Promise<Map<string, MapaDoPeriodo>> {
  const supabase = await createClient();
  const [escalas, especiais, atendimentos] = await Promise.all([
    carregarEscalas(profissionalIds),
    carregarDiasEspeciais(primeiroDia, ultimoDia),
    emLotes(profissionalIds, (lote) =>
      supabase
        .from(ATENDIMENTOS_SEM_VALOR)
        .select("inicio, fim, ap:atendimento_profissionais!inner(profissional_id)")
        .in("ap.profissional_id", lote)
        .is("excluido_em", null)
        .neq("status", "desmarcado")
        .gte("inicio", inicioDoDiaISO(primeiroDia))
        .lt("inicio", inicioDoDiaISO(somarDias(ultimoDia, 1))),
    ),
  ]);

  // Atendimentos por profissional e dia, em minutos.
  const porProfissionalEDia = new Map<string, Intervalo[]>();
  for (const a of atendimentos) {
    const ini = partesNoFuso(a.inicio);
    const fim = partesNoFuso(a.fim);
    const intervalo = { inicio: ini.minutos, fim: fim.data === ini.data ? fim.minutos : 24 * 60 };
    for (const { profissional_id } of a.ap) {
      const chave = `${profissional_id}|${ini.data}`;
      porProfissionalEDia.set(chave, [...(porProfissionalEDia.get(chave) ?? []), intervalo]);
    }
  }

  const dias: string[] = [];
  for (let d = primeiroDia; d <= ultimoDia; d = somarDias(d, 1)) dias.push(d);
  return new Map(
    profissionalIds.map((id) => [
      id,
      mapearPeriodo(
        dias,
        (d) => escalaNaData(escalas.get(id), d, especiais[d]),
        (d) => porProfissionalEDia.get(`${id}|${d}`) ?? [],
      ),
    ]),
  );
}

export type Lembretes = {
  /** De hoje até ANTECEDENCIA_DIAS à frente (aviso na barra da agenda). */
  proximos: { aniversarios: Aniversario[]; comemoracoes: Comemoracao[] };
  /** Nos dias exibidos (bolo nos cards, estrela no cabeçalho do dia). */
  exibidos: { aniversarios: Aniversario[]; comemoracoes: Comemoracao[] };
};

/** Aniversários (pacientes ativos) e datas comemorativas para a agenda. */
export async function carregarLembretes(hoje: string, primeiroDia: string, ultimoDia: string): Promise<Lembretes> {
  const supabase = await createClient();
  const [pacientes, datas] = await Promise.all([
    supabase.from("pacientes").select("id, nome, data_nascimento").eq("ativo", true).not("data_nascimento", "is", null),
    supabase.from("datas_comemorativas").select("id, nome, descricao, mes, dia, ordem, dia_semana, pascoa"),
  ]);
  if (pacientes.error) throw pacientes.error;
  if (datas.error) throw datas.error;
  const lista = pacientes.data.map((p) => ({ id: p.id, nome: p.nome, nascimento: p.data_nascimento }));
  const ate = somarDias(hoje, ANTECEDENCIA_DIAS - 1);
  return {
    proximos: { aniversarios: aniversarios(lista, hoje, ate), comemoracoes: comemoracoes(datas.data, hoje, ate) },
    exibidos: { aniversarios: aniversarios(lista, primeiroDia, ultimoDia), comemoracoes: comemoracoes(datas.data, primeiroDia, ultimoDia) },
  };
}
