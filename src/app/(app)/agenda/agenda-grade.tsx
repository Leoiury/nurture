"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ICONES } from "../blocos-do-menu";
import { ID_DO_MENU_DA_PAGINA } from "../menu-do-celular";
import { CabecalhoDoCelular } from "./cabecalho-do-celular";
import { ROTULOS_DOS_STATUS } from "@/lib/agenda/cores";
import type { AtendimentoAgenda, Lembretes, ProfissionalAgenda, Status } from "@/lib/agenda/dados";
import { semExpediente, type DiaEspecial } from "@/lib/agenda/feriados";
import type { Segmento } from "@/lib/agenda/layout";
import { formatarHora, inicioDaSemana, nomeCurtoDoDia, partesNoFuso, somarDias } from "@/lib/agenda/tempo";
import { sufixoDaVisao, type Visao } from "@/lib/agenda/visao";
import { FILTROS_VAZIOS, ajustarAoFiltro, aplicarFiltros, quantosFiltros, type Filtros, type ModoDoFiltro } from "@/lib/agenda/filtros";
import { PASSO_DO_CURSOR, ajustarMinuto, moverNaColuna, primeiroMinuto } from "@/lib/agenda/cursor";
import { conflitosDoPaciente, type OutroDoPaciente } from "@/lib/agenda/pessoal";
import { lerIdNovo, quando as quandoFormatado, type Operacao } from "@/lib/agenda/planejamento";
import { createClient as criarClienteDoNavegador } from "@/lib/supabase/client";
import { ProvedorDeAcoes } from "./acoes-da-agenda";
import { mover } from "./actions";
import { criarAtendimentos, desfazerColagem, duplicarAtendimento } from "./actions-novo-atendimento";
import { ProvedorDeArraste, type AlvoDoArraste } from "./arraste";
import { agruparPorColuna, guardarEscolhasDaSessao, lerEscolhasDaSessao, nomeAbreviado, useAlturaDoElemento, useCelular, useCorPor, useModoFoco, useMostrarDesmarcados } from "./comum";
import type { NovoNoHorario } from "./coluna-clicavel";
import { ProvedorDoCursor, type Cursor } from "./cursor-da-grade";
import { ProvedorDeTemporarias, type TemporariasDaGrade } from "./escala-temporaria-na-grade";
import { FiltrosAvancados, type OpcoesDosFiltros } from "./filtros-avancados";
import { useGestosDaAgenda } from "./gestos";
import { MenuLateral } from "./menu-lateral";
import { PainelAtendimento } from "./painel-atendimento";
import { BotoesDeLembrete } from "./lembretes";
import { BotaoNovo } from "./botao-novo";
import { PainelNovoAtendimento, type DadosEdicao } from "./painel-novo-atendimento";
import { FaixaDoPlanejamento, PainelDoNovo, usePlanejamento } from "./planejamento";
import { EscolhaDeSobrepostos, grupoDeSobrepostos } from "./sobrepostos";
import { VisaoEmpilhada } from "./visao-empilhada";
import { VisaoLadoALado } from "./visao-lado-a-lado";

const ESTILO_DO_MAIS = "size-14 items-center justify-center rounded-full bg-accent text-white shadow-lg shadow-black/20 transition hover:brightness-110 active:scale-95";

type Props = {
  /** Usuário logado: as escolhas da sessão (colunas, filtros) são de cada um. */
  dono: string;
  modo: "semana" | "dia";
  visao: Visao;
  /** Endereço da página atual em cada visão (para o seletor). */
  urlDaVisao: Record<Visao, string>;
  dias: string[];
  hoje: string;
  profissionais: ProfissionalAgenda[];
  atendimentos: AtendimentoAgenda[];
  /** Feriados, pontos facultativos e recessos da semana, por dia (AAAA-MM-DD). */
  especiais: Record<string, DiaEspecial[]>;
  /** Aniversários e datas comemorativas (próximos 15 dias e dias exibidos). */
  lembretes: Lembretes;
  /** Navegação (mês/semana), exibida na barra acima da agenda. */
  navegacao: ReactNode;
  /** A mesma navegação em coluna, para o menu lateral no modo foco (quando a barra some). */
  navegacaoNoMenu: ReactNode;
  /**
   * Planejamento (só ADMs): rascunho salvo e os atendimentos reais em que ele se
   * baseia (a semana + os citados). Ausente: agenda real.
   */
  planejamento?: { operacoes: Operacao[]; base: AtendimentoAgenda[]; urlSair: string };
  /** Fora do planejamento, para ADMs: endereço do planejamento nesta semana/dia. */
  urlDoPlanejamento?: string;
  /** Calendário pessoal do profissional: só a própria coluna; os horários dos pacientes dele com outros. */
  pessoal?: { outros: OutroDoPaciente[] };
  /** Filtro por paciente vindo da URL: vale ao navegar entre as semanas. */
  pacienteFiltrado?: { id: string; nome: string } | null;
  /** ADM que também atende: alterna entre a agenda completa e o próprio calendário. */
  alternarCalendario?: { href: string; rotulo: string };
  /** Quem atende: o "+" oferece também realizar um atendimento ou uma anamnese. */
  meuProfissional?: string;
  /** Perfil profissional: cores por status na legenda, sem plano nos filtros, e os desmarcados à vista. */
  coresDoStatus?: Record<Status, string>;
  /** Agenda completa: cores por status do usuário, para alternar com as dos planos no menu. */
  coresParaAlternar?: Record<Status, string>;
  /** Profissional e recepção: os atendimentos vêm sem valor (sem o filtro "sem valor"). */
  semValores?: boolean;
  /** Alterações temporárias da escala (férias, outro horário), por coluna "dia|profissional". */
  temporarias?: TemporariasDaGrade;
};

export function AgendaGrade({ dono, modo, visao, urlDaVisao, dias, hoje, profissionais, atendimentos, especiais, lembretes, navegacao, navegacaoNoMenu, planejamento, urlDoPlanejamento, pessoal, pacienteFiltrado, alternarCalendario, meuProfissional, coresDoStatus, coresParaAlternar, temporarias = {}, semValores = false }: Props) {
  // Colunas e filtros escolhidos continuam ao trocar de semana, dia ou visão (ver EscolhasDaSessao).
  const [guardadas] = useState(() => lerEscolhasDaSessao(dono));
  const [escolhaDeColunas, setEscolhaDeColunas] = useState<Record<string, boolean>>(guardadas?.colunas ?? {});
  // Profissionais sem atendimentos no período ficam ocultos, salvo se o usuário escolheu
  // mostrar; quem ele escondeu continua escondido (podem ser exibidos no menu).
  const ocultos = useMemo(() => {
    if (pessoal) return new Set<string>();
    return new Set(
      profissionais
        .filter((p) => {
          const escolha = escolhaDeColunas[p.id];
          return escolha === undefined ? !atendimentos.some((a) => a.profissionalIds.includes(p.id)) : !escolha;
        })
        .map((p) => p.id),
    );
  }, [pessoal, profissionais, atendimentos, escolhaDeColunas]);
  // No calendário pessoal, o dia inteiro aparece: com poucos atendimentos, quase tudo ficaria compactado.
  const [compactar, setCompactar] = useState(!pessoal);
  // Profissional: aparecem de início. ADM e recepção: a escolha fica lembrada no navegador.
  const [desmarcadosDoProfissional, setDesmarcadosDoProfissional] = useState(true);
  const [desmarcadosLembrados, setDesmarcadosLembrados] = useMostrarDesmarcados();
  const mostrarDesmarcados = coresDoStatus ? desmarcadosDoProfissional : desmarcadosLembrados;
  const setMostrarDesmarcados = coresDoStatus ? setDesmarcadosDoProfissional : setDesmarcadosLembrados;
  const [expandidos, setExpandidos] = useState<Set<string>>(new Set());
  const [menuAberto, setMenuAberto] = useState(false);
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [escolhaDeSobrepostos, setEscolhaDeSobrepostos] = useState<AtendimentoAgenda[] | null>(null);
  // true: botão "+" (formulário vazio); objeto: clique num horário da grade (pré-preenchido).
  const [criando, setCriando] = useState<boolean | NovoNoHorario>(false);
  // Avulso: o que vai ser realizado, com a data e a hora de quando foi aberto.
  const [realizando, setRealizando] = useState<{ qual: "atendimento" | "anamnese"; data: string; hora: string } | null>(null);
  const [editando, setEditando] = useState<DadosEdicao | null>(null);
  const [foco, setFoco] = useModoFoco();
  const [corPor, setCorPor] = useCorPor();
  // Cores por status: sempre no calendário do profissional; na agenda completa, se escolhido no menu.
  const coresPorStatus = coresDoStatus ?? (coresParaAlternar && corPor === "status" ? coresParaAlternar : undefined);
  const [aviso, setAviso] = useState<{ texto: string; desfazer?: () => void } | null>(null);
  // Calendário pessoal: pergunta antes de mover para um horário com impacto em outro profissional.
  const [confirmacao, setConfirmacao] = useState<{ textos: string[]; aoConfirmar: () => void } | null>(null);
  // Filtros avançados: valem durante a sessão (zeram ao recarregar). O paciente da URL entra junto.
  const [filtros, setFiltros] = useState<Filtros>(() => {
    const f = guardadas?.filtros ?? FILTROS_VAZIOS;
    return pacienteFiltrado && !f.pacientes.some((p) => p.id === pacienteFiltrado.id) ? { ...f, pacientes: [...f.pacientes, pacienteFiltrado] } : f;
  });
  // Tirou o paciente do filtro: sai também da URL, senão ele volta na próxima semana.
  const router = useRouter();
  const tirouPaciente = !!pacienteFiltrado && !filtros.pacientes.some((p) => p.id === pacienteFiltrado.id);
  useEffect(() => {
    if (!tirouPaciente) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("paciente");
    router.replace(`${url.pathname}${url.search}`, { scroll: false });
  }, [tirouPaciente, router]);
  const [modoDoFiltro, setModoDoFiltro] = useState<ModoDoFiltro>(guardadas?.modoDoFiltro ?? "esmaecer");
  // Com filtro no modo "esconder": tira colunas sem resultado e condensa as horas sem resultado.
  const [ajustarAgenda, setAjustarAgenda] = useState(guardadas?.ajustarAgenda ?? true);
  useEffect(() => {
    guardarEscolhasDaSessao(dono, { colunas: escolhaDeColunas, filtros, modoDoFiltro, ajustarAgenda });
  }, [dono, escolhaDeColunas, filtros, modoDoFiltro, ajustarAgenda]);
  const totalDeFiltros = quantosFiltros(filtros);

  // Ajustes locais (arraste): a tela muda na hora, sem esperar o servidor. Quando
  // chegam dados novos do servidor, os ajustes deixam de ser necessários.
  const [ajustes, setAjustes] = useState<Record<string, Partial<AtendimentoAgenda>>>({});
  const [dadosDoServidor, setDadosDoServidor] = useState(atendimentos);
  if (dadosDoServidor !== atendimentos) {
    setDadosDoServidor(atendimentos);
    setAjustes({});
  }
  const nomePorId = useMemo(() => new Map(profissionais.map((p) => [p.id, p.nome])), [profissionais]);
  const plano = usePlanejamento(planejamento?.operacoes ?? null, planejamento?.base ?? atendimentos, nomePorId, (texto) => setAviso({ texto }));
  const atendimentosAtuais = useMemo(() => {
    // No planejamento: a agenda simulada (real + rascunho), só nos dias exibidos.
    if (plano.ativo) return plano.simulados.filter((a) => dias.includes(a.data));
    return Object.keys(ajustes).length ? atendimentos.map((a) => (ajustes[a.id] ? { ...a, ...ajustes[a.id] } : a)) : atendimentos;
  }, [plano.ativo, plano.simulados, dias, atendimentos, ajustes]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 8000);
    return () => clearTimeout(t);
  }, [aviso]);
  const quadro = useRef<HTMLDivElement>(null);
  const alturaVisivel = useAlturaDoElemento(quadro);

  const colunasVisiveis = profissionais.filter((p) => !ocultos.has(p.id));
  // Aniversariantes ("dia|paciente") e datas comemorativas dos dias exibidos.
  const aniversariantes = useMemo(() => new Set(lembretes.exibidos.aniversarios.map((a) => `${a.data}|${a.pacienteId}`)), [lembretes]);
  const comemoracoesPorDia = useMemo(() => {
    const m: Record<string, string[]> = {};
    for (const c of lembretes.exibidos.comemoracoes) m[c.data] = [...(m[c.data] ?? []), c.nome];
    return m;
  }, [lembretes]);

  const visiveis = useMemo(() => {
    return aplicarFiltros(
      atendimentosAtuais
        // Visível se ao menos um dos profissionais estiver visível (aparece só nas colunas visíveis).
        // Filtrar por "desmarcado" no status também os mostra.
        .filter(
          (a) =>
            a.profissionalIds.some((id) => !ocultos.has(id)) &&
            (mostrarDesmarcados || filtros.status.includes("desmarcado") || a.status !== "desmarcado"),
        )
        // Bolo no card: o paciente faz aniversário no dia do atendimento.
        .map((a) => (aniversariantes.has(`${a.data}|${a.pacienteId}`) ? { ...a, aniversario: true } : a))
        // Cores por status escolhidas no menu (o calendário do profissional já chega com elas).
        .map((a) => (coresPorStatus && !coresDoStatus ? { ...a, corDoStatus: coresPorStatus[a.status] } : a)),
      filtros,
      modoDoFiltro,
    );
  }, [atendimentosAtuais, ocultos, mostrarDesmarcados, aniversariantes, filtros, modoDoFiltro, coresPorStatus, coresDoStatus]);
  const ajuste = useMemo(
    () =>
      totalDeFiltros > 0 && modoDoFiltro === "esconder" && ajustarAgenda ? ajustarAoFiltro(visiveis, colunasVisiveis.map((p) => p.id)) : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- colunasVisiveis deriva de profissionais e ocultos
    [totalDeFiltros, modoDoFiltro, ajustarAgenda, visiveis, profissionais, ocultos],
  );
  const colunas = ajuste ? colunasVisiveis.filter((p) => ajuste.profissionalIds.includes(p.id)) : colunasVisiveis;
  const exibidos = ajuste?.lista ?? visiveis;
  const porColuna = useMemo(() => agruparPorColuna(exibidos), [exibidos]);

  // Opções dos filtros: planos e tipos que aparecem no período carregado.
  const opcoesDosFiltros = useMemo<OpcoesDosFiltros>(() => {
    const planos = new Map<string, string | null>();
    const tipos = new Set<string>();
    for (const a of atendimentosAtuais) {
      planos.set(a.plano?.nome ?? "", a.plano?.cor ?? null);
      tipos.add(a.tipo ?? "");
    }
    // Os já marcados continuam na lista, mesmo fora do período.
    for (const p of filtros.planos) if (!planos.has(p)) planos.set(p, null);
    for (const t of filtros.tipos) tipos.add(t);
    const ordem = (a: string, b: string) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b));
    return {
      planos: coresDoStatus ? [] : [...planos].sort(([a], [b]) => ordem(a, b)).map(([nome, cor]) => ({ nome, cor })),
      tipos: [...tipos].sort(ordem),
    };
  }, [atendimentosAtuais, filtros.planos, filtros.tipos, coresDoStatus]);

  const planos = useMemo(() => {
    if (coresPorStatus) return ROTULOS_DOS_STATUS.map(([status, rotulo]): [string, string] => [rotulo, coresPorStatus[status]]);
    const m = new Map<string, string>();
    const tipos = new Map<string, string>();
    for (const a of atendimentos) {
      if (a.corDoTipo && a.tipo) tipos.set(a.tipo, a.corDoTipo);
      else if (a.plano) m.set(a.plano.nome, a.plano.cor);
    }
    // Tipos com cor própria (ex.: Temporário) também entram na legenda.
    for (const [tipo, cor] of tipos) m.set(`${tipo} (tipo)`, cor);
    return [...m].sort(([a], [b]) => a.localeCompare(b));
  }, [atendimentos, coresPorStatus]);

  /** No calendário pessoal, avisa antes se o novo horário afeta outro profissional. */
  function soltar(a: AtendimentoAgenda, de: string, alvo: AlvoDoArraste) {
    if (!pessoal || (alvo.dia === a.data && alvo.minuto === a.inicio)) return void moverCard(a, de, alvo);
    const fim = alvo.minuto + (a.fim - a.inicio);
    const textos: string[] = [];
    const colegas = a.profissionalNomes.filter((_, i) => a.profissionalIds[i] !== de);
    if (colegas.length) textos.push(`Este atendimento também é de ${colegas.map(nomeAbreviado).join(", ")}: o horário muda para todos.`);
    const conflitos = conflitosDoPaciente(pessoal.outros, a.pacienteId, alvo.dia, alvo.minuto, fim);
    if (conflitos.length) {
      textos.push(`${a.paciente ?? "O paciente"} já tem atendimento nesse horário com ${conflitos.flatMap((c) => c.profissionais).map(nomeAbreviado).join(", ")}. Deseja marcar mesmo assim?`);
      textos.push("Para procurar outro horário, abra o atendimento, clique em Editar e use a busca de horários livres.");
    }
    if (textos.length === 0) return void moverCard(a, de, alvo);
    setConfirmacao({ textos, aoConfirmar: () => void moverCard(a, de, alvo) });
  }

  /** Card solto em outro horário/coluna: move na hora e oferece desfazer. */
  async function moverCard(a: AtendimentoAgenda, de: string, alvo: AlvoDoArraste) {
    const para = alvo.profissionalId;
    if (alvo.dia === a.data && alvo.minuto === a.inicio && para === de) return;

    if (plano.ativo) {
      const antes = plano.mover(a, de, para, alvo);
      oferecerDesfazer(`Movido no planejamento para ${quandoFormatado(alvo.dia, alvo.minuto)}` + (para !== de ? ` · ${nomeAbreviado(nomePorId.get(para) ?? "")}` : ""), () => {
        plano.definir(antes);
        setAviso({ texto: "Movimento desfeito." });
      });
      return;
    }

    const duracao = a.fim - a.inicio;
    const ids = para === de ? a.profissionalIds : [...a.profissionalIds.filter((id) => id !== de), para];
    const original = { data: a.data, inicio: a.inicio, fim: a.fim, profissionalIds: a.profissionalIds, profissionalNomes: a.profissionalNomes };
    const aplicar = (mudanca: Partial<AtendimentoAgenda>) => setAjustes((atual) => ({ ...atual, [a.id]: mudanca }));

    aplicar({ data: alvo.dia, inicio: alvo.minuto, fim: alvo.minuto + duracao, profissionalIds: ids, profissionalNomes: ids.map((id) => nomePorId.get(id) ?? "") });
    const r = await mover({ id: a.id, data: alvo.dia, hora: formatarHora(alvo.minuto), deProfissional: de, paraProfissional: para }).catch(() => ({
      ok: false as const,
      erro: "falha de conexão",
    }));
    if (!r.ok) {
      aplicar(original);
      setAviso({ texto: `Não foi possível mover: ${r.erro}` });
      return;
    }

    const quando = `${nomeCurtoDoDia(alvo.dia)} ${alvo.dia.slice(8, 10)}/${alvo.dia.slice(5, 7)} ${formatarHora(alvo.minuto)}`;
    const especial = especiais[alvo.dia];
    oferecerDesfazer(
      `Movido para ${quando}` + (para !== de ? ` · ${nomeAbreviado(nomePorId.get(para) ?? "")}` : "") + (semExpediente(especial) ? ` (${especial![0].nome})` : ""),
      async () => {
        aplicar(original);
        setAviso(null);
        const volta = await mover({ id: a.id, data: a.data, hora: formatarHora(a.inicio), deProfissional: para, paraProfissional: de }).catch(() => ({
          ok: false as const,
          erro: "falha de conexão",
        }));
        setAviso({ texto: volta.ok ? "Movimento desfeito." : `Não foi possível desfazer: ${volta.erro}` });
      },
    );
  }

  // Ctrl+Z desfaz a última ação que ofereceu "Desfazer" (mover ou colar), mesmo depois
  // que o aviso some. Uma vez só: o botão do aviso e o atalho fazem a mesma coisa.
  const ultimoDesfazer = useRef<(() => void) | null>(null);
  function oferecerDesfazer(texto: string, desfazer: () => void | Promise<void>) {
    const umaVez = () => {
      if (ultimoDesfazer.current !== umaVez) return;
      ultimoDesfazer.current = null;
      void desfazer();
    };
    ultimoDesfazer.current = umaVez;
    setAviso({ texto, desfazer: umaVez });
  }

  function alternarProfissional(id: string) {
    setIsolado(null);
    setEscolhaDeColunas((atual) => ({ ...atual, [id]: ocultos.has(id) }));
  }

  // Celular (agenda completa): tocar no nome de um profissional mostra só ele; o selo na
  // barra volta às colunas de antes.
  const [isolado, setIsolado] = useState<{ id: string; antes: Record<string, boolean> } | null>(null);
  function isolarProfissional(id: string) {
    setIsolado({ id, antes: isolado?.antes ?? escolhaDeColunas });
    setEscolhaDeColunas(Object.fromEntries(profissionais.map((p) => [p.id, p.id === id])));
  }
  function desfazerIsolamento() {
    if (!isolado) return;
    setEscolhaDeColunas(isolado.antes);
    setIsolado(null);
  }

  function expandirSegmento(escopo: string, s: Segmento) {
    setExpandidos((atual) => {
      const novo = new Set(atual);
      for (let h = s.inicio; h < s.fim; h += 60) novo.add(`${escopo}|${h}`);
      return novo;
    });
  }

  // A visão lado a lado só faz sentido para a semana; um dia usa a empilhada.
  const visaoEfetiva: Visao = visao !== "lado" && visao !== "pessoal" ? visao : modo === "dia" ? "empilhada" : "lado";
  const ladoALado = visaoEfetiva === "lado";
  const sufixoUrl = sufixoDaVisao(visao, plano.ativo, pacienteFiltrado?.id);
  // No celular, a semana não cabe: ao abrir a agenda sem período escolhido, vai para o dia
  // (hoje, se estiver na semana). Escolher uma semana nas abas continua abrindo a semana.
  useEffect(() => {
    if (modo !== "semana" || !window.matchMedia("(max-width: 639px)").matches) return;
    if (new URLSearchParams(window.location.search).has("semana")) return;
    router.replace(`/agenda?dia=${dias.includes(hoje) ? hoje : dias[0]}${sufixoUrl}`, { scroll: false });
    // Só na abertura: a grade é recriada a cada período (key na página).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Gestos (toque): pinça abre o dia ou volta à semana; deslizar troca o período.
  const celular = useCelular();
  // Espaço do menu do celular onde entram as opções da agenda (o menu fica sempre montado).
  const alvoNoMenuDoCelular = useSyncExternalStore(
    semAssinatura,
    () => document.getElementById(ID_DO_MENU_DA_PAGINA),
    () => null,
  );
  useGestosDaAgenda(quadro, {
    aoAbrirDia: (d) => {
      if (modo === "semana") router.push(`/agenda?dia=${d}${sufixoUrl}`);
    },
    aoFecharDia: () => {
      if (modo === "dia") router.push(`/agenda?semana=${dias[0]}${sufixoUrl}`);
    },
    aoDeslizar: (direcao) => {
      if (modo === "dia") router.push(`/agenda?dia=${somarDias(dias[0], direcao)}${sufixoUrl}`);
      else router.push(`/agenda?semana=${somarDias(inicioDaSemana(dias[0]), 7 * direcao)}${sufixoUrl}`);
    },
  });

  // Ao abrir a semana atual, rola até o dia de hoje (nas visões empilhadas).
  useEffect(() => {
    if (ladoALado || modo !== "semana") return;
    const q = quadro.current;
    const secao = q?.querySelector<HTMLElement>(`section[aria-label="${hoje}"]`);
    if (!q || !secao) return;
    const rolar = () => {
      q.scrollTop = secao.offsetTop - secao.clientTop - parseFloat(getComputedStyle(secao).scrollMarginTop || "0");
    };
    rolar();
    // A grade ainda se ajusta depois de aberta (alturas medidas): acompanha o dia de hoje
    // por alguns segundos, até a pessoa mexer na agenda.
    const observador = new ResizeObserver(rolar);
    if (secao.parentElement) observador.observe(secao.parentElement);
    const eventos = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    const parar = () => {
      observador.disconnect();
      clearTimeout(fim);
      for (const e of eventos) q.removeEventListener(e, parar);
    };
    const fim = setTimeout(parar, 3000);
    for (const e of eventos) q.addEventListener(e, parar, { passive: true });
    return parar;
    // Só na abertura: a grade é recriada a cada semana (key na página).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tempo real: alguém mudou a agenda (aqui ou em outra tela) → recarrega os dados, sem
  // perder filtros nem colunas. Espera fechar painéis e formulários e terminar um arraste.
  const [mudouFora, setMudouFora] = useState(false);
  const [conectado, setConectado] = useState(false);
  useEffect(() => {
    const supabase = criarClienteDoNavegador();
    const canal = supabase
      .channel(`agenda-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "agenda_mudancas" }, () => setMudouFora(true))
      .subscribe((status) => setConectado(status === "SUBSCRIBED"));
    return () => {
      void supabase.removeChannel(canal);
    };
  }, []);
  const ocupado = !!(selecionado || criando || editando || realizando || confirmacao);
  useEffect(() => {
    if (!mudouFora || ocupado) return;
    const t = setInterval(() => {
      if (document.body.classList.contains("cursor-grabbing")) return;
      clearInterval(t);
      setMudouFora(false);
      router.refresh();
    }, 1000);
    return () => clearInterval(t);
  }, [mudouFora, ocupado, router]);

  // Teclado: horário selecionado (setas), N marca, Enter abre, Ctrl+C copia, Ctrl+V cola.
  const [cursor, setCursor] = useState<Cursor | null>(null);
  const [copiado, setCopiado] = useState<{ id: string; paciente: string | null } | null>(null);
  const segmentosDasColunas = useRef(new Map<string, Segmento[]>());
  const registrarSegmentos = useCallback((chave: string, segmentos: Segmento[] | null) => {
    if (segmentos) segmentosDasColunas.current.set(chave, segmentos);
    else segmentosDasColunas.current.delete(chave);
  }, []);
  const cardNoCursor = cursor
    ? exibidos.find((a) => a.data === cursor.dia && a.profissionalIds.includes(cursor.profissionalId) && a.inicio <= cursor.minuto && cursor.minuto < a.fim)
    : undefined;
  const inicioDoCard = cardNoCursor?.inicio;
  const fimDoCard = cardNoCursor?.fim;
  const contextoDoCursor = useMemo(
    () => ({ cursor, card: inicioDoCard !== undefined && fimDoCard !== undefined ? { inicio: inicioDoCard, fim: fimDoCard } : null, selecionar: setCursor, registrar: registrarSegmentos }),
    [cursor, inicioDoCard, fimDoCard, registrarSegmentos],
  );

  // A seleção acompanha a rolagem.
  useEffect(() => {
    if (cursor) document.querySelector("[data-cursor]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [cursor]);

  function copiar(id: string) {
    const a = atendimentosAtuais.find((x) => x.id === id);
    setCopiado({ id, paciente: a?.paciente ?? null });
    setAviso({ texto: `Copiado${a?.paciente ? `: ${a.paciente}` : ""}. Selecione um horário vazio e aperte Ctrl+V para colar.` });
  }

  async function colar(origem: { id: string; paciente: string | null }, destino: Cursor) {
    const falha = { ok: false as const, erro: "falha de conexão" };
    const dados = await duplicarAtendimento(origem.id, { data: destino.dia, hora: formatarHora(destino.minuto), profissionalId: destino.profissionalId }).catch(() => falha);
    if (!dados.ok) return setAviso({ texto: `Não foi possível colar: ${dados.erro}` });
    const antes = plano.operacoes;
    const r = await (plano.ativo ? plano.acoes.criar(dados.novo, dados.exibicao) : criarAtendimentos(dados.novo)).catch(() => falha);
    if (!r.ok) return setAviso({ texto: `Não foi possível colar: ${r.erro}` });
    const quantos = r.quantidade === 1 ? "1 atendimento" : `${r.quantidade} atendimentos`;
    const ids = "ids" in r ? r.ids : undefined;
    const texto =
      `Colado${plano.ativo ? " no planejamento" : ""}: ${quantos}${origem.paciente ? ` de ${origem.paciente}` : ""} a partir de ${quandoFormatado(destino.dia, destino.minuto)}` +
      ` · ${nomeAbreviado(nomePorId.get(destino.profissionalId) ?? "")}`;
    if (plano.ativo) {
      oferecerDesfazer(texto, () => {
        plano.definir(antes);
        setAviso({ texto: "Colagem desfeita." });
      });
    } else if (ids?.length) {
      oferecerDesfazer(texto, async () => {
        setAviso(null);
        const volta = await desfazerColagem(ids).catch(() => falha);
        setAviso({ texto: volta.ok ? `Colagem desfeita: ${volta.quantidade === 1 ? "1 atendimento excluído" : `${volta.quantidade} atendimentos excluídos`}.` : `Não foi possível desfazer: ${volta.erro}` });
        router.refresh();
      });
    } else setAviso({ texto });
    if (!plano.ativo) router.refresh();
  }

  useEffect(() => {
    function colunasNaTela() {
      return [...document.querySelectorAll<HTMLElement>("[data-coluna]")].map((el) => el.dataset.coluna!).filter((c) => segmentosDasColunas.current.has(c));
    }
    function aoTeclar(e: KeyboardEvent) {
      const alvo = e.target as HTMLElement | null;
      if (alvo?.closest("input, textarea, select, [contenteditable='true']")) return;
      const outroPainel = !!(criando || editando || realizando || confirmacao || menuAberto);
      const mod = e.ctrlKey || e.metaKey;
      const tecla = e.key.toLowerCase();

      // Copiar: o card aberto no painel, ou o do horário selecionado (sem texto selecionado na tela).
      if (mod && tecla === "c") {
        if (outroPainel || window.getSelection()?.toString()) return;
        const id = selecionado ?? cardNoCursor?.id;
        if (!id) return;
        e.preventDefault();
        copiar(id);
        return;
      }
      if (outroPainel || selecionado) return;
      if (mod && tecla === "z" && !e.shiftKey) {
        if (!ultimoDesfazer.current) return;
        e.preventDefault();
        ultimoDesfazer.current();
        return;
      }
      if (mod && tecla === "v") {
        if (!cursor || !copiado) return;
        e.preventDefault();
        void colar(copiado, cursor);
        return;
      }
      if (mod || e.altKey) return;

      if (e.key === "Escape" && cursor) return setCursor(null);
      if ((tecla === "n" || e.key === "Enter") && cursor) {
        e.preventDefault();
        if (e.key === "Enter" && cardNoCursor) return setSelecionado(cardNoCursor.id);
        return setCriando({ data: cursor.dia, hora: formatarHora(cursor.minuto), profissionalId: cursor.profissionalId });
      }
      if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
      const colunasVisiveisNaTela = colunasNaTela();
      if (colunasVisiveisNaTela.length === 0) return;
      e.preventDefault();
      const segmentosDe = (chave: string) => segmentosDasColunas.current.get(chave) ?? [];
      if (!cursor) {
        // Primeira seta: o primeiro horário de hoje (ou do primeiro dia).
        const chave = colunasVisiveisNaTela.find((c) => c.startsWith(`${hoje}|`)) ?? colunasVisiveisNaTela[0];
        const [d, p] = chave.split("|");
        const minuto = ajustarMinuto(8 * 60, segmentosDe(chave)) ?? primeiroMinuto(segmentosDe(chave));
        if (minuto !== null) setCursor({ dia: d, profissionalId: p, minuto });
        return;
      }
      const atual = `${cursor.dia}|${cursor.profissionalId}`;
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        // Sobre um card, a seleção é o card inteiro: as setas pulam para antes ou depois dele.
        const direcao = e.key === "ArrowUp" ? -1 : 1;
        const de = cardNoCursor ? (direcao === 1 ? Math.max(cardNoCursor.fim - PASSO_DO_CURSOR, cursor.minuto) : cardNoCursor.inicio) : cursor.minuto;
        const para = moverNaColuna(de, segmentosDe(atual), direcao);
        return setCursor({ ...cursor, minuto: para === de ? cursor.minuto : para });
      }
      const i = colunasVisiveisNaTela.indexOf(atual);
      const proxima = colunasVisiveisNaTela[i + (e.key === "ArrowLeft" ? -1 : 1)];
      if (!proxima) return;
      const [d, p] = proxima.split("|");
      setCursor({ dia: d, profissionalId: p, minuto: ajustarMinuto(cursor.minuto, segmentosDe(proxima)) ?? cursor.minuto });
    }
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  });

  // Lembretes, alternar calendário e planejamento na barra (computador). No celular, os
  // lembretes ficam no topo e os outros dois viram blocos do menu.
  const lembretesDoPeriodo = <BotoesDeLembrete aniversarios={lembretes.proximos.aniversarios} comemoracoes={lembretes.proximos.comemoracoes} hoje={hoje} />;
  const atalhosDoMenu = [
    ...(alternarCalendario ? [{ href: alternarCalendario.href, rotulo: alternarCalendario.rotulo, icone: pessoal ? ICONES.agenda : ICONES.meuCalendario }] : []),
    ...(urlDoPlanejamento ? [{ href: urlDoPlanejamento, rotulo: "Planejamento", icone: ICONES.planejamento }] : []),
  ];
  const atalhos = (
    <>
      {lembretesDoPeriodo}

      {alternarCalendario && (
        <Link
          href={alternarCalendario.href}
          className="inline-flex h-9 items-center rounded-full bg-surface px-3 text-sm text-muted shadow-sm ring-1 ring-black/5 transition hover:text-foreground hover:shadow"
        >
          {alternarCalendario.rotulo}
        </Link>
      )}

      {urlDoPlanejamento && (
        <Link
          href={urlDoPlanejamento}
          title="Planejar mudanças na agenda sem alterar a agenda real"
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-surface px-3 text-sm text-muted shadow-sm ring-1 ring-black/5 transition hover:text-foreground hover:shadow"
        >
          <IconePlanejamento />
          Planejamento
        </Link>
      )}
    </>
  );

  // Tocar ou clicar no card que junta os do mesmo horário (sem espaço lado a lado) abre a
  // escolha entre eles.
  function abrirCard(id: string) {
    if (document.querySelector(`[data-atendimento="${id}"][data-cascata]`)) {
      for (const lista of porColuna.values()) {
        const a = lista.find((x) => x.id === id);
        const grupo = a ? grupoDeSobrepostos(a, lista) : [];
        if (grupo.length > 1) return setEscolhaDeSobrepostos(grupo);
      }
    }
    setSelecionado(id);
  }

  const propsVisao = { dias, hoje, colunas, visiveis: exibidos, porColuna, compactar: compactar || !!ajuste, expandidos, aoExpandir: expandirSegmento, aoAbrir: abrirCard, sufixoUrl, alturaVisivel, especiais, aoCriarEm: setCriando, comemoracoes: comemoracoesPorDia, celular };

  const menuDaAgenda = (
        <MenuLateral
          embutido={celular}
          aberto={menuAberto}
          foco={foco}
          aoMudarFoco={(v) => {
            setFoco(v);
            // Ao sair do foco a barra volta; o menu pode fechar.
            if (!v) setMenuAberto(false);
          }}
          navegacao={foco && !celular ? navegacaoNoMenu : null}
          atalhos={celular ? atalhosDoMenu : undefined}
          celular={celular}
          aoFechar={() => setMenuAberto(false)}
          profissionais={profissionais}
          semProfissionais={!!pessoal}
          ocultos={ocultos}
          aoAlternar={alternarProfissional}
          aoMostrarTodos={() => setEscolhaDeColunas((atual) => ({ ...atual, ...Object.fromEntries(profissionais.map((p) => [p.id, true])) }))}
          planos={planos}
          tituloDaLegenda={coresPorStatus ? "Status" : "Planos"}
          corPor={corPor}
          aoMudarCorPor={coresParaAlternar && !coresDoStatus ? setCorPor : undefined}
          compactar={compactar}
          aoCompactar={(v) => {
            setCompactar(v);
            setExpandidos(new Set());
          }}
          mostrarDesmarcados={mostrarDesmarcados}
          aoMostrarDesmarcados={setMostrarDesmarcados}
          totalDeFiltros={totalDeFiltros}
          aoLimparFiltros={() => setFiltros(FILTROS_VAZIOS)}
          filtrosAvancados={
            <FiltrosAvancados
              filtros={filtros}
              aoMudar={setFiltros}
              modo={modoDoFiltro}
              aoMudarModo={setModoDoFiltro}
              ajustarAgenda={ajustarAgenda}
              aoAjustarAgenda={setAjustarAgenda}
              opcoes={opcoesDosFiltros}
              semValores={!!pessoal || semValores}
            />
          }
          opcoesDeVisao={
            !pessoal && <>
              <OpcaoVisao
                aoEscolher={() => setMenuAberto(false)}
                href={urlDaVisao.empilhada}
                ativa={visaoEfetiva === "empilhada"}
                rotulo="Empilhado"
                descricao={modo === "semana" ? "Um dia abaixo do outro" : "Das 08h às 18h na tela"}
                icone={<IconeEmpilhado />}
              />
              <OpcaoVisao
                aoEscolher={() => setMenuAberto(false)}
                href={urlDaVisao.ampliada}
                ativa={visaoEfetiva === "ampliada"}
                rotulo="Ampliado"
                descricao="Linhas altas, horários livres mais claros"
                icone={<IconeAmpliado />}
              />
              {modo === "semana" && !celular && (
                <OpcaoVisao
                  aoEscolher={() => setMenuAberto(false)}
                  href={urlDaVisao.lado}
                  ativa={ladoALado}
                  rotulo="Lado a lado"
                  descricao="A semana inteira numa tela"
                  icone={<IconeLadoALado />}
                />
              )}
            </>
          }
        />
  );

  // Filtros ativos e profissional isolado: na barra (computador) ou no topo (celular).
  const chips = (
    <>
      {totalDeFiltros > 0 && (
        <span role="status" aria-label="Filtros ativos" className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-accent-soft pr-1 pl-3 text-sm text-accent">
          {totalDeFiltros}
          <span className="max-sm:hidden">{totalDeFiltros === 1 ? " filtro ativo" : " filtros ativos"}</span>
          <button type="button" onClick={() => setFiltros(FILTROS_VAZIOS)} aria-label="Limpar filtros" className="rounded-full px-2 py-1 text-xs font-medium hover:bg-accent/10">
            <span className="max-sm:hidden">Limpar filtros</span>
            <span className="sm:hidden" aria-hidden>✕</span>
          </button>
        </span>
      )}

      {isolado && (
        <span role="status" className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-accent-soft pr-1 pl-3 text-sm text-accent">
          {nomeAbreviado(profissionais.find((p) => p.id === isolado.id)?.nome ?? "")}
          <button type="button" onClick={desfazerIsolamento} aria-label="Mostrar os outros profissionais" className="rounded-full px-2 py-1 text-xs font-medium hover:bg-accent/10">
            ✕
          </button>
        </span>
      )}
    </>
  );

  const grade = (
    <ProvedorDeArraste aoSoltar={soltar} aoDica={(texto) => setAviso({ texto })} outros={pessoal?.outros}>
    <ProvedorDoCursor value={contextoDoCursor}>
    <ProvedorDeTemporarias value={temporarias}>
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {plano.ativo && planejamento && <FaixaDoPlanejamento planejamento={plano} urlSair={planejamento.urlSair} aoAviso={(texto) => setAviso({ texto })} />}

      {/* Celular: o topo em duas linhas (a barra abaixo é só do computador). */}
      <CabecalhoDoCelular modo={modo} referencia={dias[0]} hoje={hoje} sufixo={sufixoUrl}>
        {chips}
        {lembretesDoPeriodo}
      </CabecalhoDoCelular>

      {/* Barra: some no modo foco (via CSS, para valer já na primeira pintura). */}
      <div data-barra-agenda className="flex shrink-0 flex-wrap items-center gap-3 max-sm:hidden">
        <button
          type="button"
          onClick={() => setMenuAberto(true)}
          aria-expanded={menuAberto}
          aria-controls="menu-agenda"
          aria-label="Filtros"
          title="Filtros"
          className="relative inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-surface shadow-sm ring-1 ring-black/5 transition hover:shadow"
        >
          <IconeFiltros />
          <ContadorOcultos quantidade={ocultos.size} />
        </button>

        {chips}

        {/* Largura mínima: sem espaço, a navegação desce para a linha de baixo em vez de transbordar. */}
        <div className="min-w-[18rem] flex-1">{navegacao}</div>

        {atalhos}

        <button
          type="button"
          onClick={() => setFoco(!foco)}
          aria-pressed={foco}
          title={foco ? "Mostrar o cabeçalho" : "Esconder o cabeçalho e ampliar a agenda"}
          aria-label={foco ? "Mostrar o cabeçalho" : "Ampliar a agenda"}
          className="inline-flex size-9 items-center justify-center rounded-full bg-surface shadow-sm ring-1 ring-black/5 transition hover:shadow"
        >
          {foco ? <IconeRecolher /> : <IconeAmpliar />}
        </button>
      </div>

      {/* Ocupa toda a altura restante; as visões ajustam a escala a ela. */}
      <div
        ref={quadro}
        // Sinaliza que a altura já foi medida e a escala ajustada (usado pelos testes).
        data-altura-medida={alturaVisivel ? "" : undefined}
        // A pinça dentro da grade é da agenda (ver gestos.ts), não ampliação da página.
        style={{ touchAction: "pan-x pan-y" }}
        className={`relative min-h-[320px] flex-1 overflow-auto rounded-3xl bg-surface shadow-[0_1px_3px_rgba(0,0,0,0.04),0_8px_24px_-12px_rgba(0,0,0,0.08)] ${
          plano.ativo ? "ring-2 ring-amber-300" : "ring-1 ring-black/[0.04]"
        } ${
          // Encaixe por dia só quando cada dia cabe na tela (na ampliada ele atrapalharia a rolagem).
          visaoEfetiva === "empilhada" ? "snap-y snap-proximity" : ""
        }`}
      >
        {ladoALado ? (
          <VisaoLadoALado {...propsVisao} colunaUnica={!!pessoal} />
        ) : (
          <VisaoEmpilhada modo={modo} ampliada={visaoEfetiva === "ampliada"} aoIsolar={celular && profissionais.length > 1 ? isolarProfissional : undefined} {...propsVisao} />
        )}
      </div>

      {/* Modo foco: botão no topo para sair dele (visível só no foco, via CSS). */}
      <button
        data-botao-flutuante
        type="button"
        onClick={() => setFoco(false)}
        title="Sair do modo foco"
        aria-label="Sair do modo foco"
        className="fixed top-3 right-3 z-30 inline-flex size-9 items-center justify-center rounded-full bg-surface/90 text-muted shadow-md ring-1 ring-black/5 backdrop-blur transition hover:text-foreground hover:shadow-lg"
      >
        <IconeRecolher />
      </button>

      {/* Modo foco: filtros num botão flutuante no canto superior esquerdo (abre o menu, com o período). */}
      <button
        data-botao-flutuante
        type="button"
        onClick={() => setMenuAberto(true)}
        aria-expanded={menuAberto}
        aria-controls="menu-agenda"
        aria-label="Filtros"
        title="Filtros e período"
        className="fixed top-3 left-3 z-30 inline-flex size-9 items-center justify-center rounded-full bg-surface/90 text-foreground shadow-md ring-1 ring-black/5 backdrop-blur transition hover:shadow-lg"
      >
        <IconeFiltros />
        <ContadorOcultos quantidade={ocultos.size} />
      </button>

      {/* Novo atendimento: sempre visível, no canto inferior direito. */}
      {meuProfissional ? (
        <BotaoNovo
          estilo={`${ESTILO_DO_MAIS} inline-flex`}
          icone={<IconeMais />}
          aoAgendar={() => setCriando(true)}
          aoRealizarAvulso={(qual) => {
            const agora = partesNoFuso(new Date());
            setRealizando({ qual, data: agora.data, hora: formatarHora(agora.minutos - (agora.minutos % 5)) });
          }}
        />
      ) : (
        <button type="button" onClick={() => setCriando(true)} aria-label="Novo atendimento" title="Novo atendimento" className={`fixed right-5 bottom-5 z-30 inline-flex max-sm:bottom-20 ${ESTILO_DO_MAIS}`}>
          <IconeMais />
        </button>
      )}

      {/* No celular, as opções da agenda ficam dentro do menu principal (MenuDoCelular). */}
      {celular ? alvoNoMenuDoCelular && createPortal(menuDaAgenda, alvoNoMenuDoCelular) : menuDaAgenda}

      {selecionado && plano.ativo && lerIdNovo(selecionado) ? (
        <PainelDoNovo key={selecionado} planejamento={plano} id={selecionado} aoFechar={() => setSelecionado(null)} />
      ) : (
        selecionado && (
          <PainelAtendimento
            key={selecionado}
            id={selecionado}
            aoFechar={() => setSelecionado(null)}
            aoEditar={(dados) => {
              setSelecionado(null);
              // No planejamento, o formulário parte de como o atendimento está no rascunho.
              const s = plano.ativo ? plano.simulados.find((x) => x.id === dados.id) : undefined;
              setEditando(
                s ? { ...dados, data: s.data, hora: formatarHora(s.inicio), duracaoMin: s.fim - s.inicio, profissionais: s.profissionalIds } : dados,
              );
            }}
          />
        )
      )}
      {criando && (
        <PainelNovoAtendimento
          key={typeof criando === "object" ? `${criando.data}${criando.hora}${criando.profissionalId}` : "novo"}
          // No próprio calendário, o "+" já traz quem atende (o ADM que também atende).
          inicial={typeof criando === "object" ? criando : pessoal && meuProfissional ? { profissionalId: meuProfissional } : undefined}
          aoFechar={() => setCriando(false)}
        />
      )}
      {realizando && <PainelNovoAtendimento key={realizando.qual} realizar={realizando.qual} inicial={{ data: realizando.data, hora: realizando.hora, profissionalId: meuProfissional }} aoFechar={() => setRealizando(null)} />}
      {editando && <PainelNovoAtendimento key={editando.id} edicao={editando} aoFechar={() => setEditando(null)} />}

      {confirmacao && (
        <>
          <div className="fixed inset-0 z-40 bg-black/20" onClick={() => setConfirmacao(null)} aria-hidden />
          <div role="alertdialog" aria-modal="true" aria-label="Confirmar novo horário" className="fixed top-1/2 left-1/2 z-50 flex w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-3xl bg-surface p-5 text-sm shadow-2xl">
            {confirmacao.textos.map((t) => (
              <p key={t}>{t}</p>
            ))}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmacao(null)} className="rounded-full bg-black/[0.04] px-4 py-2 font-medium hover:bg-black/[0.07]">
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  confirmacao.aoConfirmar();
                  setConfirmacao(null);
                }}
                className="rounded-full bg-accent px-4 py-2 font-medium text-white hover:brightness-110"
              >
                Marcar mesmo assim
              </button>
            </div>
          </div>
        </>
      )}

      {escolhaDeSobrepostos && (
        <EscolhaDeSobrepostos
          atendimentos={escolhaDeSobrepostos}
          aoEscolher={(id) => {
            setEscolhaDeSobrepostos(null);
            setSelecionado(id);
          }}
          aoFechar={() => setEscolhaDeSobrepostos(null)}
        />
      )}

      {conectado && <span data-tempo-real hidden />}
      {aviso && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-4 rounded-full max-sm:bottom-36 bg-foreground px-5 py-2.5 text-sm text-white shadow-lg"
        >
          {aviso.texto}
          {aviso.desfazer && (
            <button type="button" onClick={aviso.desfazer} className="font-semibold text-accent-soft underline-offset-2 hover:underline">
              Desfazer
            </button>
          )}
        </div>
      )}
    </div>
    </ProvedorDeTemporarias>
    </ProvedorDoCursor>
    </ProvedorDeArraste>
  );
  return plano.ativo ? <ProvedorDeAcoes value={plano.acoes}>{grade}</ProvedorDeAcoes> : grade;
}

function IconePlanejamento() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d="M2.5 13.5 5 13l7.6-7.6a1.4 1.4 0 0 0-2-2L3 11l-.5 2.5ZM9.5 4.5l2 2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

type OpcaoVisaoProps = { href: string; ativa: boolean; rotulo: string; descricao: string; icone: ReactNode; aoEscolher: () => void };

function OpcaoVisao({ href, ativa, rotulo, descricao, icone, aoEscolher }: OpcaoVisaoProps) {
  return (
    <Link
      href={href}
      // A semana continua a mesma, então o componente (e o menu aberto) seria mantido.
      onClick={aoEscolher}
      aria-current={ativa ? "page" : undefined}
      className={`flex items-center gap-3 rounded-xl px-2 py-2 transition ${ativa ? "bg-accent-soft text-accent" : "hover:bg-background"}`}
    >
      <span className={`flex size-8 items-center justify-center rounded-lg ${ativa ? "bg-surface" : "bg-black/[0.04] text-muted"}`}>{icone}</span>
      <span className="leading-tight">
        <span className="block text-sm font-medium">{rotulo}</span>
        <span className={`block text-xs ${ativa ? "text-accent/80" : "text-muted"}`}>{descricao}</span>
      </span>
    </Link>
  );
}

/** Número de profissionais ocultos, como um selo no canto do botão de filtros. */
function ContadorOcultos({ quantidade }: { quantidade: number }) {
  if (quantidade === 0) return null;
  return (
    <span
      className="absolute -top-1 -right-1 flex min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] leading-4 font-semibold text-white"
      title={`${quantidade} profissiona${quantidade === 1 ? "l oculto" : "is ocultos"}`}
    >
      {quantidade}
    </span>
  );
}

function IconeFiltros() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d="M3 4h10M3 8h10M3 12h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function IconeMais() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden>
      <path d="M11 4v14M4 11h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function IconeEmpilhado() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <rect x="2" y="2.5" width="12" height="4.5" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
      <rect x="2" y="9" width="12" height="4.5" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function IconeAmpliado() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <rect x="2" y="1.5" width="12" height="13" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
      <path d="M2 8h12" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5 4.5h4M5 11h4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function IconeLadoALado() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <rect x="1.5" y="2.5" width="3.6" height="11" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
      <rect x="6.2" y="2.5" width="3.6" height="11" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
      <rect x="10.9" y="2.5" width="3.6" height="11" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function IconeAmpliar() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5 9 7M2.5 13.5 7 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconeRecolher() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d="M13 7H9V3M3 9h4v4M9 7l4.5-4.5M7 9l-4.5 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function semAssinatura() {
  return () => {};
}
