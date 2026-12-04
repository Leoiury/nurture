"use client";

// Painel (sheet) para lançar um novo atendimento — avulso ou em série — ou editar
// um existente. Padrões automáticos (sempre editáveis): o plano vem do paciente;
// duração e valor vêm do plano; o tipo vem do primeiro profissional (tipos que ele atende).

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ROTULO_TIPO_DIA, semExpediente, type DiaEspecial } from "@/lib/agenda/feriados";
import {
  MAXIMO_DE_SESSOES,
  ROTULO_FREQUENCIA,
  candidatasDaSerie,
  datasDaSerie,
  datasSemBloqueios,
  descricaoMensal,
  type Frequencia,
} from "@/lib/agenda/recorrencia";
import { hoje as dataDeHoje, nomeCurtoDoDia, partesNoFuso, somarDias } from "@/lib/agenda/tempo";
import { AREAS, lerValor, valorSugerido } from "@/lib/agenda/valores";
import { buscaDesatualizada, horariosDaSequencia } from "@/lib/agenda/horarios-livres";
import { atendeOTipo, tipoSugerido } from "@/lib/agenda/tipos";
import { paraBusca } from "@/lib/pacientes";
import { useAcoesDaAgenda } from "./acoes-da-agenda";
import { previaDoAlcance, type Alcance } from "./actions";
import {
  buscarHorariosLivres,
  criarPaciente,
  diasEspeciaisNoPeriodo,
  escalasTemporariasNoPeriodo,
  opcoesDoFormulario,
  verificarConflitos,
  type BuscaDeHorarios,
  type Conflito,
  type HorarioSugerido,
  type OpcoesDoFormulario,
  type ResultadoCriacao,
  type Serie,
} from "./actions-novo-atendimento";
import { nomeAbreviado } from "./comum";

/** Atendimento existente aberto para edição. */
export type DadosEdicao = {
  id: string;
  recorrenciaId: string | null;
  serie: { total: number; seguintes: number } | null;
  pacienteId: string;
  pacienteNome: string;
  profissionais: string[];
  data: string;
  hora: string;
  duracaoMin: number;
  planoId: string | null;
  tipoId: string | null;
  valor: number | null;
};

type Props = {
  aoFechar: () => void;
  /** Pré-preenchimento (ex.: ao clicar num horário vazio da grade). */
  inicial?: { data?: string; hora?: string; profissionalId?: string; pacienteId?: string; tipoId?: string };
  /** Se informado, o painel edita este atendimento em vez de criar um novo. */
  edicao?: DadosEdicao;
  /** Avulso, acontecendo agora: entra no calendário e já abre para escrever. */
  realizar?: "atendimento" | "anamnese";
};


const DURACOES = [30, 45, 60];
const STATUS_INICIAIS = [
  { valor: "marcado", rotulo: "Marcado" },
  { valor: "confirmado", rotulo: "Confirmado" },
  { valor: "atendido", rotulo: "Atendido" },
] as const;

const formatoData = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
const dataCurta = (d: string) => `${nomeCurtoDoDia(d)} ${formatoData.format(new Date(`${d}T12:00:00Z`))}`;

export function PainelNovoAtendimento({ aoFechar, inicial, edicao, realizar }: Props) {
  const router = useRouter();
  const titulo = edicao ? "Editar atendimento" : realizar === "anamnese" ? "Realizar uma anamnese" : realizar ? "Realizar um atendimento" : "Novo atendimento";
  const acoes = useAcoesDaAgenda();
  const [opcoes, setOpcoes] = useState<OpcoesDoFormulario | null>(null);
  const [erroCarga, setErroCarga] = useState<string | null>(null);

  const [pacienteId, setPacienteId] = useState<string | null>(edicao?.pacienteId || null);
  const [busca, setBusca] = useState(edicao?.pacienteNome ?? "");
  const [cadastrandoPaciente, setCadastrandoPaciente] = useState(false);
  const [profissionais, setProfissionais] = useState<string[]>(
    edicao?.profissionais ?? (inicial?.profissionalId ? [inicial.profissionalId] : []),
  );
  const [data, setData] = useState(edicao?.data ?? inicial?.data ?? dataDeHoje());
  const [hora, setHora] = useState(edicao?.hora ?? inicial?.hora ?? "");
  // Na criação: outros dias, cada um com o seu horário (com repetição, cada dia vira uma série).
  const [outrosDias, setOutrosDias] = useState<{ data: string; hora: string }[]>([]);
  // Nos horários livres: escolher vários (cada um vira um dia, com os mesmos dados).
  const [variosDias, setVariosDias] = useState(false);
  const [duracao, setDuracao] = useState(edicao?.duracaoMin ?? 45);
  const [outraDuracao, setOutraDuracao] = useState(false);
  // Clicou em Salvar faltando algo: os pendentes da lista ficam em vermelho.
  const [destacarFalta, setDestacarFalta] = useState(false);
  const mostrarOutraDuracao = outraDuracao || !DURACOES.includes(duracao);
  const [planoId, setPlanoId] = useState<string | null>(edicao?.planoId ?? null);
  const [tipoId, setTipoId] = useState<string | null>(edicao?.tipoId ?? inicial?.tipoId ?? null);
  const [valor, setValor] = useState(edicao?.valor != null ? String(edicao.valor).replace(".", ",") : "");
  // Digitado à mão (ou já gravado, na edição): trocar o tipo não o substitui.
  const [valorDigitado, setValorDigitado] = useState(!!edicao);
  const [alcance, setAlcance] = useState<Alcance>("este");
  // Edição em vários: quais atendimentos entram (conferido no banco, com a mesma regra).
  const [previaDaEdicao, setPreviaDaEdicao] = useState<{ alcance: Alcance; lista: { inicio: string }[] } | null>(null);
  useEffect(() => {
    if (!edicao || alcance === "este") return;
    let ativo = true;
    previaDoAlcance(edicao.id, alcance)
      .then((lista) => ativo && setPreviaDaEdicao({ alcance, lista }))
      .catch(() => ativo && setPreviaDaEdicao({ alcance, lista: [] }));
    return () => {
      ativo = false;
    };
  }, [edicao, alcance]);
  const quantidadeNaEdicao = alcance === "este" ? 1 : previaDaEdicao?.alcance === alcance ? previaDaEdicao.lista.length : 1;
  const [status, setStatus] = useState<(typeof STATUS_INICIAIS)[number]["valor"]>("marcado");
  const [observacao, setObservacao] = useState("");

  // Vários profissionais: juntos no mesmo horário ou em sequência (um atendimento com cada, colados).
  const [emSequencia, setEmSequencia] = useState(false);
  const [repetir, setRepetir] = useState(false);
  const [frequencia, setFrequencia] = useState<Frequencia>("semanal");
  const [fimPor, setFimPor] = useState<"data" | "sessoes">("data");
  const [ate, setAte] = useState("");
  const [sessoes, setSessoes] = useState(10);
  const [pularFeriados, setPularFeriados] = useState(true);
  const [especiais, setEspeciais] = useState<Record<string, DiaEspecial[]>>({});

  const [conflitos, setConflitos] = useState<Conflito[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // Etapa de confirmação ao salvar (plano padrão, plano dos futuros, alcance do valor).
  const [confirmando, setConfirmando] = useState(false);
  const [tornarPadrao, setTornarPadrao] = useState(false);
  const [planoNosFuturos, setPlanoNosFuturos] = useState(false);
  const [escopoValor, setEscopoValor] = useState<"so_este" | "futuros" | "todos">("so_este");

  useEffect(() => {
    let ativo = true;
    opcoesDoFormulario()
      .then((o) => {
        if (!ativo) return;
        setOpcoes(o);
        if (realizar === "anamnese") setTipoId(o.tipos.find((t) => t.abreAnamnese && /anamnese/i.test(t.nome))?.id ?? null);
        // Perfil profissional: sempre participa do que marca.
        if (!edicao && o.meuProfissional) {
          const eu = o.profissionais.find((p) => p.id === o.meuProfissional);
          setProfissionais((atual) => (atual.includes(o.meuProfissional!) ? atual : [o.meuProfissional!, ...atual]));
          setTipoId((atual) => atual ?? tipoSugerido(eu, o.tipos));
        }
        // Aberto a partir de uma coluna (profissional já escolhido): sugere o tipo.
        if (!edicao && inicial?.profissionalId) {
          setTipoId((atual) => atual ?? tipoSugerido(o.profissionais.find((p) => p.id === inicial.profissionalId), o.tipos));
        }
      })
      .catch((e: Error) => {
        if (ativo) setErroCarga(e.message);
      });
    return () => {
      ativo = false;
    };
    // Só na abertura: o painel é recriado (key) a cada novo horário/edição.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Aberto a partir de um paciente (ex.: na anamnese): já vem escolhido, com o plano dele.
  const pacienteAplicado = useRef(false);
  useEffect(() => {
    if (!opcoes || !inicial?.pacienteId || pacienteAplicado.current) return;
    pacienteAplicado.current = true;
    const p = opcoes.pacientes.find((x) => x.id === inicial.pacienteId);
    if (p) escolherPaciente(p.id, p.nome, p.plano_id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só quando as opções chegam
  }, [opcoes]);

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") aoFechar();
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [aoFechar]);

  const serie: Serie = repetir
    ? { frequencia, fim: fimPor === "data" ? { tipo: "data", ate: ate || data } : { tipo: "sessoes", quantidade: sessoes }, pularFeriados }
    : null;
  // Datas candidatas (com folga, para repor sessões puladas) — definem até quando consultar feriados.
  const candidatas = useMemo(
    () => (serie && data ? candidatasDaSerie(data, serie.frequencia, serie.fim) : data ? [data] : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, repetir, frequencia, fimPor, ate, sessoes],
  );
  const bloqueado = (d: string) => semExpediente(especiais[d]);
  const datas = useMemo(
    () => {
      if (!serie) return [data];
      return serie.pularFeriados ? datasSemBloqueios(data, serie.frequencia, serie.fim, bloqueado) : datasDaSerie(data, serie.frequencia, serie.fim);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, repetir, frequencia, fimPor, ate, sessoes, pularFeriados, especiais],
  );
  // Datas da série que caíram em feriado/recesso e foram puladas (até a última data mantida).
  const puladas = serie?.pularFeriados ? candidatas.filter((d) => bloqueado(d) && d <= (datas.at(-1) ?? d)) : [];
  // Outros dias (só na criação): as datas de cada um, pela mesma regra de repetição.
  const comOutrosDias = !edicao && !realizar && outrosDias.length > 0;
  const datasDosOutros = useMemo(
    () =>
      outrosDias.map((d) => {
        if (!d.data) return [];
        if (!serie) return [d.data];
        return serie.pularFeriados ? datasSemBloqueios(d.data, serie.frequencia, serie.fim, bloqueado) : datasDaSerie(d.data, serie.frequencia, serie.fim);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [outrosDias, repetir, frequencia, fimPor, ate, sessoes, pularFeriados, especiais],
  );
  // Todas as datas candidatas, para consultar os feriados do período inteiro.
  const todasCandidatas = useMemo(() => {
    const extras = outrosDias.flatMap((d) => (!d.data ? [] : serie ? candidatasDaSerie(d.data, serie.frequencia, serie.fim) : [d.data]));
    return extras.length ? [...candidatas, ...extras].sort() : candidatas;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidatas, outrosDias]);

  /** Vários dias pelos horários livres: o primeiro escolhido é o dia principal; os outros, "outros dias". */
  function alternarHorario(s: HorarioSugerido) {
    const igual = (d: { data: string; hora: string }) => d.data === s.data && d.hora === s.hora;
    if (hora && igual({ data, hora })) {
      const [proximo, ...resto] = outrosDias;
      if (proximo) {
        setData(proximo.data);
        setHora(proximo.hora);
        setOutrosDias(resto);
      } else setHora("");
      return;
    }
    if (outrosDias.some(igual)) return setOutrosDias(outrosDias.filter((d) => !igual(d)));
    if (!hora) {
      setData(s.data);
      setHora(s.hora);
    } else {
      const novo = { data: s.data, hora: s.hora };
      setOutrosDias([...outrosDias, novo].sort((a, b) => `${a.data}${a.hora}`.localeCompare(`${b.data}${b.hora}`)));
    }
    if (profissionais.length === 0 || sequencia) setProfissionais(s.profissionalIds);
  }

  function adicionarDia() {
    const ultimo = outrosDias.at(-1) ?? { data, hora };
    setOutrosDias([...outrosDias, { data: ultimo.data ? somarDias(ultimo.data, 1) : "", hora }]);
  }

  // Com vários profissionais: um atendimento para cada, juntos ou em sequência (na ordem
  // escolhida), cada um com o tipo que ele atende (o do formulário, se ele atende; senão
  // o sugerido) e o valor da área.
  const separados = !edicao && profissionais.length > 1;
  const sequencia = separados && emSequencia;
  /** Um atendimento para cada profissional, a partir de um horário (juntos ou em sequência). */
  function itensPara(inicio: string) {
    if (!separados || !inicio || !opcoes) return [];
    const horas = sequencia ? horariosDaSequencia(inicio, duracao, profissionais.length) : profissionais.map(() => inicio);
    if (!horas) return [];
    const doFormulario = opcoes.tipos.find((t) => t.id === tipoId);
    return profissionais.map((id, i) => {
      const tipo =
        doFormulario && atendeOTipo(doFormulario, id) ? doFormulario.id : (tipoSugerido(opcoes.profissionais.find((p) => p.id === id), opcoes.tipos) ?? tipoId);
      return { profissionalId: id, hora: horas[i], tipo: opcoes.tipos.find((t) => t.id === tipo) ?? null };
    });
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const itensDaSequencia = useMemo(() => itensPara(hora), [separados, sequencia, hora, duracao, profissionais, tipoId, opcoes]);

  // Feriados e recessos do período das datas candidatas (de todos os dias).
  useEffect(() => {
    if (!todasCandidatas.length) return;
    let ativo = true;
    const t = setTimeout(() => {
      diasEspeciaisNoPeriodo(todasCandidatas[0], todasCandidatas.at(-1)!)
        .then((r) => {
          if (ativo) setEspeciais(r);
        })
        .catch(() => {});
    }, 250);
    return () => {
      ativo = false;
      clearTimeout(t);
    };
  }, [todasCandidatas]);

  // Profissional com a escala alterada no período (férias, outro horário): aviso, sem bloquear.
  const [temporarias, setTemporarias] = useState<Awaited<ReturnType<typeof escalasTemporariasNoPeriodo>>>([]);
  useEffect(() => {
    if (!todasCandidatas.length || !profissionais.length) return;
    let ativo = true;
    const t = setTimeout(() => {
      escalasTemporariasNoPeriodo(profissionais, todasCandidatas[0], todasCandidatas.at(-1)!)
        .then((r) => {
          if (ativo) setTemporarias(r);
        })
        .catch(() => {});
    }, 250);
    return () => {
      ativo = false;
      clearTimeout(t);
    };
  }, [todasCandidatas, profissionais]);
  const temporariasNasDatas =
    todasCandidatas.length && profissionais.length ? temporarias.filter((t) => profissionais.includes(t.profissionalId) && todasCandidatas.some((d) => t.inicio <= d && d <= t.fim)) : [];

  // Conflitos: consulta o banco um instante depois da última mudança nos campos.
  useEffect(() => {
    if (!hora || !data) return;
    const temporizador = setTimeout(() => {
      // Na edição, o próprio atendimento (e a série, se o alcance for além dele) não conta.
      const ignorar = edicao ? { id: edicao.id, recorrenciaId: alcance === "este" ? null : edicao.recorrenciaId } : undefined;
      // Com vários: cada atendimento no seu horário, só com o seu profissional.
      // Outros dias: as mesmas consultas, cada dia no seu horário.
      const dias = [{ data, hora }, ...(edicao || realizar ? [] : outrosDias.filter((d) => d.data && d.hora))];
      const consultas = dias.flatMap((d) =>
        separados
          ? itensPara(d.hora).map((i) => verificarConflitos({ data: d.data, hora: i.hora, duracaoMin: duracao, serie, profissionais: [i.profissionalId], pacienteId }))
          : [verificarConflitos({ data: d.data, hora: d.hora, duracaoMin: duracao, serie, profissionais, pacienteId, ignorar })],
      );
      Promise.all(consultas)
        .then((r) => setConflitos(r.flat().sort((a, b) => a.inicio.localeCompare(b.inicio))))
        .catch(() => setConflitos([]));
    }, 400);
    return () => clearTimeout(temporizador);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, hora, duracao, repetir, frequencia, fimPor, ate, sessoes, pularFeriados, profissionais, pacienteId, alcance, separados, itensDaSequencia, outrosDias]);

  const paciente = opcoes?.pacientes.find((p) => p.id === pacienteId) ?? null;
  const sugestoes = useMemo(() => {
    if (!opcoes || paciente) return [];
    const termo = paraBusca(busca);
    if (termo.length < 2) return [];
    return opcoes.pacientes.filter((p) => paraBusca(p.nome).includes(termo)).slice(0, 8);
  }, [opcoes, paciente, busca]);

  /** Valor sugerido: o da área do tipo no plano; sem ele, o valor padrão do plano. */
  function sugerirValor(idPlano: string | null, idTipo: string | null) {
    const plano = opcoes?.planos.find((p) => p.id === idPlano);
    const doTipo = opcoes?.tipos.find((t) => t.id === idTipo);
    const v = doTipo?.cobrar === false ? null : valorSugerido(plano, doTipo?.area);
    setValor(v != null ? String(v).replace(".", ",") : "");
    setValorDigitado(false);
  }

  function escolherPlano(id: string | null) {
    setPlanoId(id);
    const plano = opcoes?.planos.find((p) => p.id === id);
    if (plano) {
      setDuracao(plano.duracao_padrao_min);
      sugerirValor(id, tipoId);
    }
  }

  /** Trocar o tipo atualiza o valor sugerido, a não ser que ele tenha sido digitado. */
  function escolherTipo(id: string | null) {
    setTipoId(id);
    if (planoId && !valorDigitado) sugerirValor(planoId, id);
  }

  function escolherPaciente(id: string, nome: string, planoPadrao: string | null) {
    setPacienteId(id);
    setBusca(nome);
    if (planoPadrao) escolherPlano(planoPadrao);
  }

  function adicionarProfissional(id: string) {
    if (!id || profissionais.includes(id)) return;
    if (profissionais.length === 0 && !tipoId && opcoes) {
      escolherTipo(tipoSugerido(opcoes.profissionais.find((p) => p.id === id), opcoes.tipos));
    }
    // Cada atendimento tem um profissional: na edição, escolher outro é trocar.
    setProfissionais(edicao ? [id] : [...profissionais, id]);
  }

  // Plano e valor: perguntas ao salvar (plano padrão, plano dos futuros, alcance do valor).
  const pacienteAtual = opcoes?.pacientes.find((p) => p.id === pacienteId) ?? null;
  const planoDoPaciente = pacienteAtual?.plano_id ?? null;
  const planoInicial = edicao ? edicao.planoId : planoDoPaciente;
  const planoMudou = !!pacienteId && !!planoId && planoId !== planoInicial;
  const podeTornarPadrao = planoMudou && planoId !== planoDoPaciente;
  // O perfil profissional não mexe nos valores: dos ajustes, só o plano padrão.
  // Sem valores: profissional e recepção. Sem plano (e só os conflitos do paciente): só o profissional.
  const semValores = !!opcoes?.semValores;
  const ehDoProfissional = !!opcoes?.profissional;
  const perguntarPlano = planoMudou && !ehDoProfissional;
  const valorAtual = lerValor(valor);
  const perguntarValor = !semValores && !!edicao && !Number.isNaN(valorAtual) && valorAtual !== edicao.valor;
  // Paciente com atendimento no horário: o profissional confirma antes de marcar.
  const conflitosDoPaciente = ehDoProfissional ? conflitos.filter((c) => c.tipo === "paciente") : [];
  const tipoAtual = opcoes?.tipos.find((t) => t.id === tipoId) ?? null;
  const segmento = tipoAtual ? (AREAS.find((a) => a.valor === tipoAtual.area)?.rotulo ?? tipoAtual.nome) : "sem tipo";

  async function salvar() {
    setErro(null);
    const valorNumero = lerValor(valor);
    if (valorNumero !== null && Number.isNaN(valorNumero)) return setErro("Valor inválido.");
    if (!confirmando && (perguntarPlano || perguntarValor || conflitosDoPaciente.length > 0)) return setConfirmando(true);
    setSalvando(true);
    const comuns = { pacienteId: pacienteId ?? "", profissionais, data, hora, duracaoMin: duracao, planoId, tipoId, valor: valorNumero };
    // Como o card aparece (usado pelo planejamento, que simula antes de gravar).
    const plano = opcoes?.planos.find((p) => p.id === planoId);
    const exibicao = {
      paciente: opcoes?.pacientes.find((p) => p.id === pacienteId)?.nome ?? busca,
      plano: plano ? { nome: plano.nome, cor: plano.cor } : null,
      tipo: opcoes?.tipos.find((t) => t.id === tipoId)?.nome ?? null,
      corDoTipo: opcoes?.tipos.find((t) => t.id === tipoId)?.cor ?? null,
    };
    // Com a pergunta do valor, ela decide o alcance do valor (o resto da série mantém o seu).
    const valorSoNeste = perguntarValor && alcance !== "este";
    const novo = { ...comuns, serie, status, observacao: observacao.trim() };
    // Cada dia (o principal e os outros): um atendimento, ou um com cada profissional.
    const dias = [{ data, hora }, ...(comOutrosDias ? outrosDias : [])];
    const lote = dias.flatMap((d) =>
      separados
        ? itensPara(d.hora).map((i) => ({
            novo: {
              ...novo,
              data: d.data,
              profissionais: [i.profissionalId],
              hora: i.hora,
              tipoId: i.tipo?.id ?? null,
              // Valor digitado vale para todos; senão, o do plano para a área de cada tipo.
              valor: valorDigitado ? valorNumero : valorSugerido(plano, i.tipo?.area),
            },
            exibicao: { ...exibicao, tipo: i.tipo?.nome ?? null, corDoTipo: i.tipo?.cor ?? null, area: i.tipo?.area ?? null },
          }))
        : [{ novo: { ...novo, data: d.data, hora: d.hora }, exibicao: { ...exibicao, area: tipoAtual?.area ?? null } }],
    );
    // Todos de uma vez: entram juntos ou nenhum.
    const resultado = await (separados || comOutrosDias
      ? acoes.criarEmSequencia(
          lote.map((i) => i.novo),
          lote.map((i) => i.exibicao),
        )
      : edicao
      ? acoes.editar({ ...comuns, id: edicao.id, alcance, valorSoNeste }, { ...exibicao, area: tipoAtual?.area ?? null })
      : acoes.criar(novo, { ...exibicao, area: tipoAtual?.area ?? null })
    ).catch(() => ({ ok: false as const, erro: "Falha de conexão ao salvar." }));
    if (!resultado.ok) {
      setSalvando(false);
      return setErro(resultado.erro);
    }

    const ajustes = {
      pacienteId: pacienteId!,
      ignorarId: edicao?.id ?? null,
      planoPadrao: podeTornarPadrao && tornarPadrao ? planoId : undefined,
      planoNosFuturos: perguntarPlano && planoNosFuturos ? planoId! : undefined,
      valores:
        perguntarValor && escopoValor !== "so_este" ? { valor: valorNumero, escopo: escopoValor, area: tipoAtual?.area ?? null, tipoId } : undefined,
    };
    if (ajustes.planoPadrao !== undefined || ajustes.planoNosFuturos || ajustes.valores) {
      const r = await acoes
        .ajustar(ajustes, { paciente: exibicao.paciente, planoPadrao: plano?.nome ?? null, planoNosFuturos: exibicao.plano, segmento })
        .catch(() => ({ ok: false as const, erro: "Falha de conexão." }));
      if (!r.ok) {
        setSalvando(false);
        return setErro(`O atendimento foi salvo, mas: ${r.erro}`);
      }
    }
    const criado = realizar ? (resultado as Extract<ResultadoCriacao, { ok: true }>).ids?.[0] : undefined;
    if (criado) return router.push(`/atendimento/${criado}`);
    setSalvando(false);
    aoFechar();
  }

  const conflitosPorData = new Set(conflitos.map((c) => partesNoFuso(c.inicio).data));
  const especialDaData = especiais[data];
  // O que falta para marcar, à vista no topo do painel: cada item fica verde quando cumprido.
  const requisitos = [
    { rotulo: "Selecionar paciente", ok: !!pacienteId },
    { rotulo: "Selecionar profissional", ok: profissionais.length > 0 },
    { rotulo: "Selecionar data", ok: !!data },
    { rotulo: "Selecionar horário", ok: !!hora },
    ...(realizar === "anamnese" ? [{ rotulo: "Selecionar tipo", ok: !!tipoAtual }] : []),
  ];
  // Outros dias: todos com data, horário e ao menos uma data na repetição.
  const outrosProntos = !comOutrosDias || outrosDias.every((d, i) => d.data && d.hora && datasDosOutros[i]?.length > 0 && (!separados || itensPara(d.hora).length > 0));
  const totalACriar = (datas.length + (comOutrosDias ? datasDosOutros.reduce((s, l) => s + l.length, 0) : 0)) * (separados ? profissionais.length : 1);
  const podeSalvar =
    requisitos.every((r) => r.ok) && datas.length > 0 && !salvando && (!separados || itensDaSequencia.length > 0) && outrosProntos;

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/20" onClick={aoFechar} aria-hidden />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col bg-surface shadow-2xl"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-4">
          <h2 className="text-lg font-semibold">{titulo}</h2>
          <button type="button" onClick={aoFechar} className="rounded-full px-2 py-1 text-muted hover:bg-background" aria-label="Fechar">
            ✕
          </button>
        </div>

        {acoes.planejamento && (
          <p className="shrink-0 border-b border-amber-200 bg-amber-50 px-5 py-2 text-xs text-amber-900">
            No planejamento: salvar só altera o rascunho. Avisos de conflito e horários livres ainda consideram a agenda real.
          </p>
        )}
        {erroCarga && <p className="p-5 text-sm text-danger">{erroCarga}</p>}
        {!opcoes && !erroCarga && <p className="p-5 text-sm text-muted">Carregando…</p>}

        {opcoes && (
          <form
            className="flex min-h-0 flex-1 flex-col"
            onSubmit={(e) => {
              e.preventDefault();
              if (!podeSalvar) return setDestacarFalta(true);
              void salvar();
            }}
          >
            <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-4">
              {confirmando ? (
                <section aria-label="Confirmar plano e valor" className="flex flex-col gap-4 text-sm">
                  <p className="font-medium">Antes de salvar:</p>
                  {conflitosDoPaciente.length > 0 && (
                    <div role="alert" className="flex flex-col gap-1 rounded-xl bg-amber-50 p-3 text-amber-900 ring-1 ring-amber-200">
                      <p className="font-medium">O paciente já tem atendimento nesse horário. Deseja marcar mesmo assim?</p>
                      <ul className="list-disc pl-5 text-[13px]">
                        {conflitosDoPaciente.slice(0, 6).map((c, i) => (
                          <li key={i}>{c.descricao}</li>
                        ))}
                      </ul>
                      <p className="text-xs">Para procurar outro horário, volte e use a busca de horários livres.</p>
                    </div>
                  )}
                  {perguntarPlano && (
                    <fieldset className="flex flex-col gap-2 rounded-xl bg-black/[0.03] p-3">
                      <legend className="sr-only">Plano</legend>
                      {podeTornarPadrao && (
                        <label className="flex cursor-pointer items-start gap-2">
                          <input type="checkbox" checked={tornarPadrao} onChange={(e) => setTornarPadrao(e.target.checked)} className="mt-0.5 size-4 accent-[var(--accent)]" />
                          <span>
                            Tornar <strong>{opcoes.planos.find((p) => p.id === planoId)?.nome}</strong> o plano padrão de {pacienteAtual?.nome}
                          </span>
                        </label>
                      )}
                      {!ehDoProfissional && <label className="flex cursor-pointer items-start gap-2">
                        <input type="checkbox" checked={planoNosFuturos} onChange={(e) => setPlanoNosFuturos(e.target.checked)} className="mt-0.5 size-4 accent-[var(--accent)]" />
                        <span>
                          Passar os atendimentos futuros de {pacienteAtual?.nome} para esse plano
                          <span className="block text-xs text-muted">Cada um com o valor do plano para a sua área. Desmarcados não mudam.</span>
                        </span>
                      </label>}
                    </fieldset>
                  )}
                  {perguntarValor && (
                    <fieldset className="flex flex-col gap-2 rounded-xl bg-black/[0.03] p-3">
                      <legend className="mb-1 font-medium">
                        Valor de {valorAtual === null ? "vazio" : `R$ ${valor}`} vale para ({segmento}):
                      </legend>
                      {(
                        [
                          ["so_este", "Não, apenas este atendimento"],
                          ["futuros", "Sim, todos os futuros atendimentos"],
                          ...(opcoes.ehAdm ? [["todos", "Sim, todos os anteriores e os futuros"] as const] : []),
                        ] as const
                      ).map(([v, rotulo]) => (
                        <label key={v} className="flex cursor-pointer items-center gap-2">
                          <input type="radio" name="escopo-valor" checked={escopoValor === v} onChange={() => setEscopoValor(v)} className="accent-[var(--accent)]" />
                          {rotulo}
                        </label>
                      ))}
                      <p className="text-xs text-muted">
                        Atendimentos de {pacienteAtual?.nome} da mesma área. Desmarcados e excluídos não mudam; cada mudança fica nas observações do atendimento.
                      </p>
                    </fieldset>
                  )}
                </section>
              ) : (
                <>
              {!edicao && requisitos.some((r) => !r.ok) && <ListaDeRequisitos itens={requisitos} destacar={destacarFalta} />}

              {/* Paciente */}
              <Campo rotulo="Paciente" id="campo-paciente">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <input
                      id="campo-paciente"
                      value={busca}
                      onChange={(e) => {
                        setBusca(e.target.value);
                        setPacienteId(null);
                      }}
                      placeholder="Buscar pelo nome…"
                      autoComplete="off"
                      className={entrada}
                    />
                    {sugestoes.length > 0 && (
                      <ul role="listbox" aria-label="Pacientes encontrados" className="absolute inset-x-0 top-full z-10 mt-1 max-h-64 overflow-y-auto rounded-xl bg-surface p-1 shadow-lg ring-1 ring-black/10">
                        {sugestoes.map((p) => (
                          <li key={p.id}>
                            <button
                              type="button"
                              role="option"
                              aria-selected={false}
                              onClick={() => escolherPaciente(p.id, p.nome, p.plano_id)}
                              className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-background"
                            >
                              {p.nome}
                              {p.responsavel && <span className="block text-xs text-muted">Resp.: {p.responsavel}</span>}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <button type="button" onClick={() => setCadastrandoPaciente(true)} className={botaoSecundario} title="Cadastrar novo paciente">
                    + Novo
                  </button>
                </div>
                {busca.trim().length >= 2 && !paciente && sugestoes.length === 0 && (
                  <p className="text-xs text-muted">Nenhum paciente com esse nome. Use “+ Novo” para cadastrar.</p>
                )}
                {cadastrandoPaciente && (
                  <CadastroRapido
                    nomeInicial={paciente ? "" : busca}
                    planos={ehDoProfissional ? [] : opcoes.planos}
                    aoCancelar={() => setCadastrandoPaciente(false)}
                    aoCriar={(novo) => {
                      setOpcoes({ ...opcoes, pacientes: [...opcoes.pacientes, novo].sort((a, b) => a.nome.localeCompare(b.nome)) });
                      escolherPaciente(novo.id, novo.nome, novo.plano_id);
                      setCadastrandoPaciente(false);
                    }}
                  />
                )}
              </Campo>

              {/* Profissionais */}
              <Campo rotulo={edicao || realizar ? "Profissional" : "Profissionais"} id="campo-profissional">
                <div className="flex flex-wrap gap-1.5">
                  {profissionais.map((id) => {
                    const p = opcoes.profissionais.find((x) => x.id === id);
                    return (
                      <span key={id} className="inline-flex items-center gap-1 rounded-full bg-accent-soft py-1 pr-1 pl-3 text-sm text-accent">
                        {p ? nomeAbreviado(p.nome) : "—"}
                        {id !== opcoes.meuProfissional && !edicao && !realizar && (
                          <button
                            type="button"
                            onClick={() => setProfissionais(profissionais.filter((x) => x !== id))}
                            className="rounded-full px-1.5 hover:bg-accent/10"
                            aria-label={`Remover ${p?.nome}`}
                          >
                            ×
                          </button>
                        )}
                      </span>
                    );
                  })}
                </div>
                {!realizar && !(edicao && ehDoProfissional) && <select id="campo-profissional" value="" onChange={(e) => adicionarProfissional(e.target.value)} className={entrada}>
                  <option value="">{edicao ? "Trocar de profissional" : profissionais.length ? "+ Adicionar outro profissional" : "Escolher profissional…"}</option>
                  {opcoes.profissionais
                    .filter((p) => !profissionais.includes(p.id))
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome}
                        {p.especialidade ? ` — ${p.especialidade}` : ""}
                      </option>
                    ))}
                </select>}
              </Campo>

              {separados && (
                <fieldset className="-mt-2 flex flex-col gap-1.5 text-sm">
                  <legend className="sr-only">Como marcar com vários profissionais</legend>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input type="radio" name="sequencia" checked={!emSequencia} onChange={() => setEmSequencia(false)} className="accent-[var(--accent)]" />
                    Juntos, no mesmo horário
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input type="radio" name="sequencia" checked={emSequencia} onChange={() => setEmSequencia(true)} className="accent-[var(--accent)]" />
                    Em sequência, um atendimento após o outro
                  </label>
                </fieldset>
              )}

              {/* Quando */}
              <div className="grid grid-cols-2 gap-3">
                <Campo rotulo="Data" id="campo-data">
                  <input id="campo-data" type="date" value={data} onChange={(e) => setData(e.target.value)} required className={entrada} />
                </Campo>
                <Campo rotulo="Início" id="campo-hora">
                  <input id="campo-hora" type="time" step={900} value={hora} onChange={(e) => setHora(e.target.value)} required className={entrada} />
                </Campo>
              </div>

              {/* Outros dias: cada um com o seu horário; com repetição, cada dia vira uma série. */}
              {!edicao && !realizar && (
                <section aria-label="Outros dias" className="-mt-2 flex flex-col gap-2">
                  {outrosDias.map((d, i) => {
                    const n = i + 2;
                    const mudar = (campo: "data" | "hora", valor: string) => setOutrosDias(outrosDias.map((x, j) => (j === i ? { ...x, [campo]: valor } : x)));
                    return (
                      <div key={i} role="group" aria-label={`Dia ${n}`} className="grid grid-cols-[1fr_1fr_auto] items-center gap-3">
                        <input type="date" aria-label={`Data do dia ${n}`} value={d.data} onChange={(e) => mudar("data", e.target.value)} required className={entrada} />
                        <input type="time" aria-label={`Início do dia ${n}`} step={900} value={d.hora} onChange={(e) => mudar("hora", e.target.value)} required className={entrada} />
                        <button
                          type="button"
                          onClick={() => setOutrosDias(outrosDias.filter((_, j) => j !== i))}
                          aria-label={`Tirar o dia ${n}`}
                          className="rounded-full px-2 py-1 text-muted hover:bg-black/[0.05] hover:text-danger"
                        >
                          ✕
                        </button>
                        {d.data && (
                          <span className="col-span-3 -mt-1.5 text-[11px] text-muted">
                            {dataCurta(d.data)}
                            {repetir && datasDosOutros[i] && ` · ${datasDosOutros[i].length} atendimento${datasDosOutros[i].length === 1 ? "" : "s"}`}
                          </span>
                        )}
                      </div>
                    );
                  })}
                  <button type="button" onClick={adicionarDia} className="self-start text-sm font-medium text-accent hover:underline">
                    + Outro dia
                  </button>
                </section>
              )}

              {separados && (
                <section aria-label={sequencia ? "Sequência" : "Atendimentos"} className="-mt-2 flex flex-col gap-1 rounded-xl bg-black/[0.03] px-3 py-2 text-sm">
                  {itensDaSequencia.length === 0 ? (
                    <p className="text-xs text-muted">{hora ? "A sequência passa da meia-noite." : "Escolha o início (ou um horário livre abaixo)."}</p>
                  ) : (
                    <ol className="flex flex-col gap-1">
                      {itensDaSequencia.map((i, n) => (
                        <li key={i.profissionalId} className="flex items-center gap-2">
                          <span className="tabular-nums text-muted">{i.hora}</span>
                          <span className="font-medium">{nomeAbreviado(opcoes.profissionais.find((p) => p.id === i.profissionalId)?.nome ?? "")}</span>
                          <span className="truncate text-xs text-muted">{i.tipo?.nome ?? "sem tipo"}</span>
                          {sequencia && n > 0 && (
                            <button
                              type="button"
                              onClick={() => setProfissionais(profissionais.map((id, k) => (k === n - 1 ? profissionais[n] : k === n ? profissionais[n - 1] : id)))}
                              className="ml-auto rounded-full px-2 text-xs text-muted hover:bg-black/[0.05] hover:text-foreground"
                              aria-label={`Antecipar ${opcoes.profissionais.find((p) => p.id === i.profissionalId)?.nome}`}
                            >
                              ↑
                            </button>
                          )}
                        </li>
                      ))}
                    </ol>
                  )}
                  <p className="text-[11px] text-muted">{sequencia ? "Um atendimento com cada profissional, colados, cada um com a duração abaixo." : "Um atendimento separado com cada profissional: cada um tem o próprio status, valor, registro e guia."}</p>
                </section>
              )}

              <Campo rotulo="Duração (min)" id="campo-duracao">
                <div className="flex items-center gap-1.5">
                  {DURACOES.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        setDuracao(d);
                        setOutraDuracao(false);
                      }}
                      aria-pressed={!mostrarOutraDuracao && duracao === d}
                      className={`rounded-full px-3 py-1.5 text-sm ${!mostrarOutraDuracao && duracao === d ? "bg-accent text-white" : "bg-black/[0.04] hover:bg-black/[0.07]"}`}
                    >
                      {d}
                    </button>
                  ))}
                  {/* Outra duração: o campo só aparece quando escolhida (ou quando o plano já traz outra). */}
                  {!mostrarOutraDuracao && (
                    <button type="button" onClick={() => setOutraDuracao(true)} className="rounded-full bg-black/[0.04] px-3 py-1.5 text-sm hover:bg-black/[0.07]">
                      Outra
                    </button>
                  )}
                  {mostrarOutraDuracao && <input
                    id="campo-duracao"
                    type="number"
                    min={5}
                    max={720}
                    step={5}
                    value={duracao}
                    onChange={(e) => setDuracao(Number(e.target.value))}
                    className={`${entradaBase} w-24`}
                    aria-label="Duração em minutos"
                    autoFocus={outraDuracao}
                  />}
                </div>
              </Campo>

              {/* Plano, tipo e valor */}
              <div className="grid grid-cols-2 gap-3">
                {!ehDoProfissional && <Campo rotulo="Plano" id="campo-plano">
                  <select id="campo-plano" value={planoId ?? ""} onChange={(e) => escolherPlano(e.target.value || null)} className={entrada}>
                    <option value="">—</option>
                    {opcoes.planos
                      .filter((p) => p.ativo || p.id === planoId)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nome}
                          {!p.ativo && " (inativo)"}
                        </option>
                      ))}
                  </select>
                </Campo>}
                {!semValores && <Campo rotulo="Valor (R$)" id="campo-valor">
                  <input
                    id="campo-valor"
                    disabled={tipoAtual?.cobrar === false}
                    inputMode="decimal"
                    value={valor}
                    onChange={(e) => {
                      setValor(e.target.value);
                      setValorDigitado(true);
                    }}
                    placeholder="—"
                    className={entrada}
                  />
                </Campo>}
              </div>
              {!semValores && tipoAtual?.cobrar === false && <p className="-mt-2 text-xs text-muted">Este tipo não é cobrado: o atendimento fica sem valor.</p>}
              {/* Editando um atendimento com plano diferente do padrão do paciente. */}
              {edicao && planoDoPaciente && planoId === edicao.planoId && planoId !== planoDoPaciente && (
                <div role="note" className="-mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">
                  <span>
                    O plano padrão de {pacienteAtual?.nome} é <strong>{opcoes.planos.find((p) => p.id === planoDoPaciente)?.nome}</strong>
                    {(() => {
                      const v = valorSugerido(opcoes.planos.find((p) => p.id === planoDoPaciente), tipoAtual?.area);
                      return v != null ? ` (R$ ${String(v).replace(".", ",")})` : "";
                    })()}
                    .
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPlanoId(planoDoPaciente);
                      sugerirValor(planoDoPaciente, tipoId);
                    }}
                    className="font-semibold underline underline-offset-2"
                  >
                    {semValores ? "Usar esse plano" : "Usar esse plano e valor"}
                  </button>
                </div>
              )}
              {realizar === "anamnese" && !tipoAtual && (
                <p role="alert" className="text-sm text-danger">O tipo Anamnese está inativo. Reative-o em Configurações → Tipos.</p>
              )}
              <div className="grid grid-cols-2 gap-3 empty:hidden">
                {realizar !== "anamnese" && <Campo rotulo="Tipo" id="campo-tipo">
                  <select id="campo-tipo" value={tipoId ?? ""} onChange={(e) => escolherTipo(e.target.value || null)} className={entrada}>
                    <option value="">—</option>
                    {opcoes.tipos.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.nome}
                      </option>
                    ))}
                  </select>
                </Campo>}
                {/* Na edição, status e observações ficam no painel do atendimento. */}
                {!edicao && !realizar && (
                  <Campo rotulo="Status" id="campo-status">
                    <select id="campo-status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className={entrada}>
                      {STATUS_INICIAIS.map((s) => (
                        <option key={s.valor} value={s.valor}>
                          {s.rotulo}
                        </option>
                      ))}
                    </select>
                  </Campo>
                )}
              </div>
              {(() => {
                // Só avisa: a clínica pode ter exceções (ex.: cobrir um colega).
                const tipo = opcoes.tipos.find((t) => t.id === tipoId);
                // Com vários, cada um recebe o tipo que atende: o aviso não se aplica.
                const fora = tipo && !separados ? profissionais.filter((id) => !atendeOTipo(tipo, id)) : [];
                return fora.length > 0 ? (
                  <p className="-mt-2 text-xs text-muted">
                    {fora.map((id) => nomeAbreviado(opcoes.profissionais.find((p) => p.id === id)?.nome ?? "")).join(", ")}{" "}
                    {fora.length === 1 ? "não está" : "não estão"} entre quem atende “{tipo!.nome}”.
                  </p>
                ) : null;
              })()}

              <BuscaDeHorariosLivres
                pronta={(!!tipoId || sequencia) && duracao > 0}
                criterio={{ dataInicial: data || dataDeHoje(), duracaoMin: duracao, profissionais, tipoId, pacienteId, ignorarId: edicao?.id, emSequencia: sequencia }}
                nomeDoProfissional={(id) => nomeAbreviado(opcoes.profissionais.find((p) => p.id === id)?.nome ?? "")}
                escolhidos={[{ data, hora }, ...(variosDias ? outrosDias : [])]}
                varios={edicao || realizar ? undefined : { ativo: variosDias, aoMudar: setVariosDias }}
                aoEscolher={(s) => {
                  if (variosDias && !edicao && !realizar) return alternarHorario(s);
                  setData(s.data);
                  setHora(s.hora);
                  // Em sequência, a sugestão traz a ordem dos atendimentos.
                  if (profissionais.length === 0 || sequencia) setProfissionais(s.profissionalIds);
                }}
              />

              {!edicao && (
                <Campo rotulo="Observação" id="campo-observacao">
                  <textarea id="campo-observacao" value={observacao} onChange={(e) => setObservacao(e.target.value)} rows={2} className={entrada} />
                </Campo>
              )}

              {/* Na criação: repetição. Na edição: a quais atendimentos do paciente aplicar. */}
              {edicao ? (
                <AlcanceDaEdicao
                  edicao={edicao}
                  profissional={opcoes.profissionais.find((p) => p.id === edicao.profissionais[0])?.nome ?? null}
                  valor={alcance}
                  aoMudar={setAlcance}
                  previa={previaDaEdicao?.alcance === alcance ? previaDaEdicao.lista : null}
                />
              ) : realizar ? null : (
              <section aria-label="Repetição" className={`flex flex-col gap-3 ${repetir ? "rounded-2xl bg-black/[0.03] p-4" : ""}`}>
                <button
                  type="button"
                  aria-pressed={repetir}
                  onClick={() => setRepetir(!repetir)}
                  title={repetir ? "Deixar de repetir" : "Repetir este atendimento (semanal, quinzenal…)"}
                  className={`flex items-center gap-2 self-start rounded-full px-4 py-1.5 text-sm font-medium ring-1 transition ${
                    repetir ? "bg-accent text-white ring-accent" : "text-accent ring-accent/50 hover:bg-accent-soft"
                  }`}
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M2.5 7.5a5.5 5.5 0 0 1 9.6-3.6L13.5 5.5" />
                    <path d="M13.5 2v3.5H10" />
                    <path d="M13.5 8.5a5.5 5.5 0 0 1-9.6 3.6L2.5 10.5" />
                    <path d="M2.5 14v-3.5H6" />
                  </svg>
                  <span>Repetir</span>
                </button>
                {repetir && (
                  <>
                    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Frequência">
                      {(Object.keys(ROTULO_FREQUENCIA) as Frequencia[]).map((f) => (
                        <button
                          key={f}
                          type="button"
                          role="radio"
                          aria-checked={frequencia === f}
                          onClick={() => setFrequencia(f)}
                          className={`rounded-full px-3 py-1.5 text-sm ${frequencia === f ? "bg-accent text-white" : "bg-surface ring-1 ring-black/10 hover:bg-background"}`}
                        >
                          {ROTULO_FREQUENCIA[f]}
                        </button>
                      ))}
                    </div>
                    {frequencia === "mensal" && data && <p className="text-xs text-muted">Sempre na {descricaoMensal(data)}.</p>}
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <label className="flex items-center gap-1.5">
                        <input type="radio" name="fim" checked={fimPor === "data"} onChange={() => setFimPor("data")} className="accent-[var(--accent)]" />
                        Até
                      </label>
                      <input
                        type="date"
                        value={ate}
                        min={data}
                        onChange={(e) => {
                          setAte(e.target.value);
                          setFimPor("data");
                        }}
                        className={`${entradaBase} w-40`}
                        aria-label="Repetir até"
                      />
                      <label className="ml-2 flex items-center gap-1.5">
                        <input type="radio" name="fim" checked={fimPor === "sessoes"} onChange={() => setFimPor("sessoes")} className="accent-[var(--accent)]" />
                        ou
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={MAXIMO_DE_SESSOES}
                        value={sessoes}
                        onChange={(e) => {
                          setSessoes(Number(e.target.value));
                          setFimPor("sessoes");
                        }}
                        className={`${entradaBase} w-20`}
                        aria-label="Número de sessões"
                      />
                      sessões
                    </div>
                    <label className="flex cursor-pointer items-center gap-2 text-sm">
                      <input type="checkbox" checked={pularFeriados} onChange={(e) => setPularFeriados(e.target.checked)} className="accent-[var(--accent)]" />
                      Pular feriados e recessos
                    </label>
                    <PreviaDaSerie
                      datas={datas}
                      puladas={puladas}
                      especiais={especiais}
                      comConflito={conflitosPorData}
                      semDataFinal={fimPor === "data" && !ate}
                    />
                  </>
                )}
              </section>
              )}

              {especialDaData && (
                <p className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200" aria-live="polite">
                  {especialDaData.map((d) => `${ROTULO_TIPO_DIA[d.tipo]}: ${d.nome}`).join(" · ")}
                  {semExpediente(especialDaData) ? " — dá para marcar mesmo assim." : ""}
                </p>
              )}

              {temporariasNasDatas.length > 0 && opcoes && (
                <p role="note" aria-label="Escala alterada" className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
                  {temporariasNasDatas
                    .map(
                      (t) =>
                        `${nomeAbreviado(opcoes.profissionais.find((p) => p.id === t.profissionalId)?.nome ?? "")}: ${t.motivo} (${dataCurta(t.inicio)} a ${dataCurta(t.fim)}${t.semHorario ? ", não atende" : ", escala alterada"})`,
                    )
                    .join(" · ")}
                  {" — dá para marcar mesmo assim."}
                </p>
              )}

              {conflitos.length > 0 && (
                <section className="flex flex-col gap-1 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200" aria-live="polite">
                  <p className="font-medium">Atenção: {conflitos.length === 1 ? "há 1 conflito" : `há ${conflitos.length} conflitos`} (dá para salvar mesmo assim)</p>
                  <ul className="list-disc pl-5 text-[13px]">
                    {conflitos.slice(0, 6).map((c, i) => (
                      <li key={i}>{c.descricao}</li>
                    ))}
                    {conflitos.length > 6 && <li>e mais {conflitos.length - 6}…</li>}
                  </ul>
                </section>
              )}
                </>
              )}
            </div>

            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-5 py-3">
              {erro && (
                <p role="alert" className="mr-auto text-sm text-danger">
                  {erro}
                </p>
              )}
              <button type="button" onClick={confirmando ? () => setConfirmando(false) : aoFechar} className={botaoSecundario}>
                {confirmando ? "Voltar" : "Cancelar"}
              </button>
              <button
                type="submit"
                disabled={salvando}
                // Falta algo: fica apagado (a lista acima mostra o quê).
                data-incompleto={podeSalvar ? undefined : ""}
                onClick={(e) => {
                  // Antes da validação do navegador: leva até a lista do que falta e destaca os pendentes.
                  if (podeSalvar) return;
                  e.preventDefault();
                  setDestacarFalta(true);
                  e.currentTarget.form?.querySelector("[aria-label=\"Para marcar\"]")?.scrollIntoView({ behavior: "smooth", block: "center" });
                }}
                className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-white transition hover:brightness-110 disabled:opacity-50 data-[incompleto]:opacity-50"
              >
                {salvando
                  ? "Salvando…"
                  : confirmando
                    ? "Confirmar e salvar"
                    : realizar
                    ? realizar === "anamnese" ? "Iniciar anamnese" : "Iniciar atendimento"
                    : edicao
                    ? quantidadeNaEdicao > 1
                      ? `Salvar ${quantidadeNaEdicao} atendimentos`
                      : "Salvar alterações"
                    : totalACriar > 1
                      ? `Salvar ${totalACriar} atendimentos`
                      : "Salvar"}
              </button>
            </div>
          </form>
        )}
      </aside>
    </>
  );
}

function ListaDeRequisitos({ itens, destacar }: { itens: { rotulo: string; ok: boolean }[]; destacar: boolean }) {
  return (
    <ul aria-label="Para marcar" className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-2xl bg-black/[0.03] px-4 py-3 text-sm">
      {itens.map((r) => (
        <li key={r.rotulo} className={`flex items-center gap-2 transition-colors ${r.ok ? "text-emerald-700" : destacar ? "font-medium text-danger" : "text-muted"}`}>
          <span aria-hidden className={`inline-flex size-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${r.ok ? "bg-emerald-600 text-white" : "bg-black/[0.07] text-muted"}`}>
            {r.ok ? "✓" : "✕"}
          </span>
          <span>
            {r.rotulo}
            <span className="sr-only">{r.ok ? ": feito" : ": pendente"}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

// Base sem largura, para campos pequenos definirem a sua; "entrada" ocupa a linha toda.
const entradaBase =
  "rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft";
const entrada = `w-full ${entradaBase}`;
const botaoSecundario = "shrink-0 rounded-full bg-black/[0.04] px-4 py-2 text-sm font-medium hover:bg-black/[0.07]";

function Campo({ rotulo, id, children }: { rotulo: string; id: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-semibold tracking-wide text-muted uppercase">
        {rotulo}
      </label>
      {children}
    </div>
  );
}

type PreviaProps = {
  datas: string[];
  puladas: string[];
  especiais: Record<string, DiaEspecial[]>;
  comConflito: Set<string>;
  semDataFinal: boolean;
};

function PreviaDaSerie({ datas, puladas, especiais, comConflito, semDataFinal }: PreviaProps) {
  if (semDataFinal) return <p className="text-xs text-muted">Escolha a data final ou o número de sessões.</p>;
  if (datas.length === 0) return <p className="text-xs text-danger">Nenhuma data: a data final é anterior ao início.</p>;
  const visiveis = datas.slice(0, 16);
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs text-muted">
        {datas.length} atendimento{datas.length === 1 ? "" : "s"}: {dataCurta(datas[0])} até {dataCurta(datas.at(-1)!)}
        {datas.length >= MAXIMO_DE_SESSOES && ` (limite de ${MAXIMO_DE_SESSOES})`}
      </p>
      <ul className="flex flex-wrap gap-1" aria-label="Datas da série">
        {visiveis.map((d) => (
          <li
            key={d}
            className={`rounded-md px-1.5 py-0.5 text-[11px] tabular-nums ${comConflito.has(d) ? "bg-amber-100 text-amber-900" : "bg-surface ring-1 ring-black/5"}`}
            title={comConflito.has(d) ? "Há conflito nesta data" : undefined}
          >
            {dataCurta(d)}
          </li>
        ))}
        {datas.length > visiveis.length && <li className="px-1 text-[11px] text-muted">+{datas.length - visiveis.length}</li>}
      </ul>
      {puladas.length > 0 && (
        <p className="text-xs text-amber-800" aria-label="Datas puladas">
          Pulada{puladas.length === 1 ? "" : "s"}:{" "}
          {puladas.map((d) => `${dataCurta(d)} (${especiais[d]?.[0]?.nome ?? "feriado"})`).join(", ")}
        </p>
      )}
    </div>
  );
}

type PacienteCriado = OpcoesDoFormulario["pacientes"][number];

export function CadastroRapido({
  nomeInicial,
  planos,
  aoCancelar,
  aoCriar,
}: {
  nomeInicial: string;
  planos: OpcoesDoFormulario["planos"];
  aoCancelar: () => void;
  aoCriar: (p: PacienteCriado) => void;
}) {
  const [nome, setNome] = useState(nomeInicial);
  const [responsavel, setResponsavel] = useState("");
  const [celular, setCelular] = useState("");
  const [planoId, setPlanoId] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function salvar() {
    setSalvando(true);
    setErro(null);
    const r = await criarPaciente({ nome, responsavel, celular, planoId }).catch(() => ({ ok: false as const, erro: "Falha de conexão." }));
    setSalvando(false);
    if (!r.ok) return setErro(r.erro);
    aoCriar(r.paciente);
  }

  return (
    <div role="group" aria-label="Novo paciente" className="mt-1 flex flex-col gap-3 rounded-2xl bg-black/[0.03] p-4">
      <p className="text-sm font-medium">Novo paciente</p>
      <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome completo" aria-label="Nome do paciente" className={entrada} />
      <input value={responsavel} onChange={(e) => setResponsavel(e.target.value)} placeholder="Responsável (opcional)" aria-label="Responsável" className={entrada} />
      <div className="grid grid-cols-2 gap-2">
        <input value={celular} onChange={(e) => setCelular(e.target.value)} placeholder="Celular" inputMode="tel" aria-label="Celular" className={entrada} />
        {planos.length > 0 && <select value={planoId ?? ""} onChange={(e) => setPlanoId(e.target.value || null)} aria-label="Plano do paciente" className={entrada}>
          <option value="">Plano…</option>
          {planos.filter((p) => p.ativo).map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>}
      </div>
      {erro && <p className="text-xs text-danger">{erro}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={aoCancelar} className={botaoSecundario}>
          Cancelar
        </button>
        <button type="button" onClick={() => void salvar()} disabled={salvando || nome.trim().length < 3} className="rounded-full bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
          {salvando ? "Salvando…" : "Cadastrar"}
        </button>
      </div>
    </div>
  );
}

const diaLongo = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" });
const dataDaPrevia = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit" });

/**
 * A quais atendimentos aplicar a edição (com ou sem série): só este; todos do paciente no
 * mesmo dia da semana e horário (todos mudam de data e horário igualmente); ou este e todos
 * os próximos do paciente (data e horário mudam só neste). Os dois últimos: de agora em
 * diante e com o mesmo profissional; mostra quais atendimentos entram.
 */
function AlcanceDaEdicao({
  edicao,
  profissional,
  valor,
  aoMudar,
  previa,
}: {
  edicao: DadosEdicao;
  profissional: string | null;
  valor: Alcance;
  aoMudar: (a: Alcance) => void;
  previa: { inicio: string }[] | null;
}) {
  const dia = diaLongo.format(new Date(`${edicao.data}T12:00:00Z`));
  const quando = `${dia === "sábado" || dia === "domingo" ? "todo" : "toda"} ${dia} às ${edicao.hora}`;
  const com = profissional ? ` com ${nomeAbreviado(profissional)}` : "";
  const opcoes: [Alcance, string][] = [
    ["este", "Só este atendimento"],
    ["mesmo_horario", `Todos de ${edicao.pacienteNome} ${quando}${com}`],
    ["proximos_do_paciente", `Este e todos os próximos de ${edicao.pacienteNome}${com}`],
  ];
  const MOSTRAR = 8;
  return (
    <fieldset className="flex flex-col gap-1.5 rounded-2xl bg-black/[0.03] p-4 text-sm">
      <legend className="sr-only">Aplicar a</legend>
      <p className="mb-1 text-xs font-semibold tracking-wide text-muted uppercase">Aplicar a</p>
      {opcoes.map(([v, rotulo]) => (
        <label key={v} className="flex cursor-pointer items-start gap-2">
          <input type="radio" name="alcance-edicao" checked={valor === v} onChange={() => aoMudar(v)} className="mt-0.5 accent-[var(--accent)]" />
          {rotulo}
        </label>
      ))}
      {valor !== "este" && (
        <div role="status" aria-label="Atendimentos atingidos" className="mt-1 flex flex-col gap-1 text-xs">
          <p className="text-muted">
            {valor === "mesmo_horario"
              ? "Data e horário mudam igualmente em todos (ex.: de terça 10:30 para quinta 14:00)."
              : "Paciente, plano, tipo, valor e profissional mudam em todos; data e horário, só neste."}
          </p>
          {previa ? (
            <p>
              <span className="font-medium">{previa.length === 1 ? "1 atendimento" : `${previa.length} atendimentos`} (só de agora em diante): </span>
              <span className="text-muted first-letter:uppercase">
                {previa
                  .slice(0, MOSTRAR)
                  .map((x) => dataDaPrevia.format(new Date(x.inicio)).replace(",", ""))
                  .join(" · ")}
                {previa.length > MOSTRAR && ` · e mais ${previa.length - MOSTRAR}`}
              </span>
            </p>
          ) : (
            <p className="text-muted">Conferindo…</p>
          )}
        </div>
      )}
    </fieldset>
  );
}

type BuscaProps = {
  pronta: boolean;
  criterio: BuscaDeHorarios;
  nomeDoProfissional: (id: string) => string;
  /** Os horários já escolhidos (no modo de vários dias, mais de um). */
  escolhidos: { data: string; hora: string }[];
  /** Só na criação: escolher vários horários, um atendimento em cada. */
  varios?: { ativo: boolean; aoMudar: (ativo: boolean) => void };
  aoEscolher: (s: HorarioSugerido) => void;
};

/** Turnos da lista de horários livres: manhã até 12:00, tarde depois. */
const PERIODOS = [
  { rotulo: "Manhã", ate: 12 * 60 },
  { rotulo: "Tarde", ate: 24 * 60 },
];
const horaEmMinutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));

/** Busca de horários livres (depois de definidos tipo e duração). */
function BuscaDeHorariosLivres({ pronta, criterio, nomeDoProfissional, escolhidos, varios, aoEscolher }: BuscaProps) {
  const [estado, setEstado] = useState<
    | { tipo: "ocioso" }
    | { tipo: "buscando" }
    | { tipo: "pronto"; sugestoes: HorarioSugerido[]; ate: string; feita: BuscaDeHorarios }
    | { tipo: "erro" }
  >({ tipo: "ocioso" });

  async function buscar() {
    const feita = criterio;
    setEstado({ tipo: "buscando" });
    try {
      const r = await buscarHorariosLivres(feita);
      setEstado({ tipo: "pronto", ...r, feita });
    } catch {
      setEstado({ tipo: "erro" });
    }
  }

  const desatualizada = estado.tipo === "pronto" && buscaDesatualizada(estado.feita, estado.ate, estado.sugestoes, criterio);
  const variosAtivo = !!varios?.ativo;
  // Vários dias: depois do primeiro, só os horários dos mesmos profissionais (na mesma
  // ordem, em sequência), porque todos os dias recebem os mesmos dados.
  const ordemDe = (ids: string[]) => (criterio.emSequencia ? ids.join() : [...ids].sort().join());
  const doGrupo = (s: HorarioSugerido) => !variosAtivo || criterio.profissionais.length === 0 || !escolhidos.some((e) => e.hora) || ordemDe(s.profissionalIds) === ordemDe(criterio.profissionais);
  const porDia = new Map<string, HorarioSugerido[]>();
  if (estado.tipo === "pronto") for (const s of estado.sugestoes.filter(doGrupo)) porDia.set(s.data, [...(porDia.get(s.data) ?? []), s]);
  const alternativas = criterio.profissionais.length === 0;
  // Em sequência, cada sugestão diz a ordem dos atendimentos.
  const ordem = !!criterio.emSequencia && criterio.profissionais.length > 1;

  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-black/[0.03] p-4" aria-label="Horários livres">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium">Horários livres</p>
        <button
          type="button"
          disabled={!pronta || estado.tipo === "buscando"}
          onClick={() => void buscar()}
          className="rounded-full bg-surface px-3 py-1.5 text-sm ring-1 ring-black/10 hover:bg-background disabled:opacity-50"
        >
          {estado.tipo === "buscando" ? "Buscando…" : estado.tipo === "pronto" ? "Buscar de novo" : "Buscar horários livres"}
        </button>
      </div>
      {varios && (
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" checked={varios.ativo} onChange={(e) => varios.aoMudar(e.target.checked)} className="size-4 accent-[var(--accent)]" />
          Lançar em dias diferentes
        </label>
      )}
      {variosAtivo && <p className="-mt-1 text-xs text-muted">Escolha quantos horários quiser: cada um vira um atendimento, com os mesmos dados.</p>}
      {!pronta && <p className="text-xs text-muted">Escolha o tipo e a duração para buscar.</p>}
      {estado.tipo === "erro" && <p className="text-xs text-danger">Não foi possível buscar agora.</p>}
      {estado.tipo === "pronto" && (
        <>
          {desatualizada && <p className="text-xs text-amber-800">Os critérios mudaram — busque de novo para atualizar.</p>}
          {estado.sugestoes.length === 0 ? (
            <p className="text-xs text-muted">Nenhum horário livre até {dataCurta(estado.ate)}.</p>
          ) : (
            <ul className="flex flex-col gap-2" aria-label="Sugestões de horário">
              {[...porDia].map(([dia, lista]) => (
                <li key={dia} aria-label={dataCurta(dia)} className="flex flex-col gap-1.5 rounded-xl bg-surface px-3 py-2 ring-1 ring-black/5">
                  <span className="text-xs font-semibold first-letter:uppercase">{dataCurta(dia)}</span>
                  {PERIODOS.map(({ rotulo, ate }, i) => {
                    const doPeriodo = lista.filter((s) => horaEmMinutos(s.hora) < ate && (i === 0 || horaEmMinutos(s.hora) >= PERIODOS[i - 1].ate));
                    return (
                      <div key={rotulo} role="group" aria-label={rotulo} className="grid grid-cols-[3.25rem_1fr] items-start gap-2">
                        <span className="pt-1 text-[11px] font-medium tracking-wide text-muted uppercase">{rotulo}</span>
                        <div className="flex flex-wrap gap-1">
                          {doPeriodo.length === 0 && <span className="pt-1 text-xs text-muted">—</span>}
                          {doPeriodo.map((s) => {
                            const ativo = escolhidos.some((e) => s.data === e.data && s.hora === e.hora);
                            return (
                              <button
                                key={`${s.hora}${s.profissionalIds.join()}`}
                                type="button"
                                onClick={() => aoEscolher(s)}
                                aria-pressed={ativo}
                                className={`rounded-lg px-2 py-1 text-xs tabular-nums ${ativo ? "bg-accent text-white" : "bg-background ring-1 ring-black/10 hover:ring-accent"}`}
                              >
                                {s.hora}
                                {alternativas && ` · ${s.profissionalIds.map(nomeDoProfissional).join(", ")}`}
                                {ordem && ` · ${s.profissionalIds.map(nomeDoProfissional).join(" → ")}`}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </li>
              ))}
            </ul>
          )}
          <p className="text-[11px] text-muted">
            Próximas 2 semanas, na escala de cada profissional (sem escala cadastrada: seg–sex, 08–12 e 13–18), sem feriados e
            recessos.
          </p>
        </>
      )}
    </section>
  );
}
