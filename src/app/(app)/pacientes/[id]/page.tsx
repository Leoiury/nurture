import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { coresDoStatus } from "@/lib/agenda/cores";
import { ATENDIMENTOS_SEM_VALOR } from "@/lib/agenda/sem-valor";
import { FUSO } from "@/lib/agenda/tempo";
import { ehProfissional, podeVerClinico, semValores, usuarioAtual } from "@/lib/auth/usuario";
import { pacientesOcultosParaMim } from "@/lib/pacientes-ocultos";
import { createClient } from "@/lib/supabase/server";
import { guiasDoPaciente } from "../../agenda/actions-guias";
import { tipoDevolutiva } from "../../notificacoes/actions";
import { carregarPendencias } from "../../notificacoes/dados";
import { carregarArquivos } from "../../arquivos/dados";
import { ListaDeArquivos } from "../../arquivos/lista-de-arquivos";
import { DevolutivasDoPaciente, type DevolutivaDoPaciente } from "./devolutivas-do-paciente";
import { FichaDoPaciente } from "./ficha-do-paciente";
import { HistoricoDoPaciente, type AtendimentoDoHistorico } from "./historico-do-paciente";
import { GuiasDoPaciente } from "./guias-do-paciente";
import { ResponsaveisDoPaciente, type ResponsavelDaFicha } from "./responsaveis-do-paciente";

export const metadata: Metadata = { title: "Paciente · Nurture" };

const dataDaAnamnese = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit", year: "numeric" });

const FICHA =
  "id, nome, responsavel, data_nascimento, cpf, celular, email, endereco, bairro, cidade, uf, cep, plano_id, ativo, nivel_cadastral, pendencias_cadastrais, foto, plano:planos(nome, cor)";
// A mesma ficha para o perfil profissional, sem acesso à tabela de planos.
const FICHA_SEM_VALOR =
  "id, nome, responsavel, data_nascimento, cpf, celular, email, endereco, bairro, cidade, uf, cep, plano_id, ativo, nivel_cadastral, pendencias_cadastrais, foto, plano:planos_equipe(nome, cor)" as typeof FICHA;

const HISTORICO = `id, inicio, fim, status, motivo_desmarcacao, recorrencia_id,
         profissionais:atendimento_profissionais(profissional:profissionais(nome)),
         tipo:tipos_atendimento(nome, devolutiva),
         plano:planos(nome, cor),
         observacoes:atendimentos_observacoes(count)`;
const HISTORICO_SEM_VALOR = `id, inicio, fim, status, motivo_desmarcacao, recorrencia_id,
         profissionais:atendimento_profissionais(profissional:profissionais(nome)),
         tipo:tipos_atendimento(nome, devolutiva),
         plano:planos_equipe(nome, cor),
         observacoes:atendimentos_observacoes(count)` as typeof HISTORICO;

export default async function PacientePage({ params, searchParams }: PageProps<"/pacientes/[id]">) {
  const { id } = await params;
  // "Gerar guia" no menu da ficha: abre o formulário da guia.
  const novaGuia = (await searchParams).guia === "nova";
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();

  // Sem valores: profissional e recepção (dados pelas views). Só o profissional não vê o plano.
  const [semValor, profissional] = await Promise.all([semValores(), ehProfissional()]);
  // Conteúdo clínico: a recepção não vê nem a lista (o banco também bloqueia).
  const [clinico, eu] = await Promise.all([podeVerClinico(), usuarioAtual()]);
  const anamneses = clinico
    ? await supabase
        .from("anamneses")
        .select("id, titulo, versao, salva_em, criado_em, profissional:profissionais(nome)")
        .eq("paciente_id", id)
        .order("criado_em", { ascending: false })
    : null;
  if (anamneses?.error) throw new Error("Não foi possível carregar as anamneses.");
  const registros = clinico
    ? await supabase
        .from("registros_atendimento")
        .select("id, atendimento_id, profissional_id, versao, salvo_em, profissional:profissionais(nome), atendimento:atendimentos_equipe!inner(inicio, paciente_id)")
        .eq("atendimento.paciente_id", id)
        .gt("versao", 0)
        .order("salvo_em", { ascending: false })
    : null;
  if (registros?.error) throw new Error("Não foi possível carregar os registros.");

  const [paciente, atendimentos, planos, vinculos] = await Promise.all([
    supabase
      .from("pacientes")
      .select(semValor ? FICHA_SEM_VALOR : FICHA)
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from(semValor ? ATENDIMENTOS_SEM_VALOR : "atendimentos")
      .select(semValor ? HISTORICO_SEM_VALOR : HISTORICO)
      .eq("paciente_id", id)
      .is("excluido_em", null)
      .order("inicio", { ascending: false })
      .limit(1000),
    supabase.from((semValor ? "planos_equipe" : "planos") as "planos").select("id, nome, ativo, exige_guia").order("nome"),
    supabase
      .from("paciente_responsaveis")
      .select("responsavel:responsaveis(id, nome, cpf, email, whatsapp, foto, pacientes:paciente_responsaveis(paciente:pacientes(id, nome)))")
      .eq("paciente_id", id)
      .order("criado_em"),
  ]);
  if (paciente.error || atendimentos.error || planos.error || vinculos.error) throw new Error("Não foi possível carregar o paciente.");
  if (!paciente.data) notFound();

  // Conteúdo clínico: a recepção não vê (o banco também bloqueia).
  const arquivos = clinico ? await carregarArquivos(id) : null;

  const [ocultos, guias, pendencias, tipoDaDevolutiva] = await Promise.all([pacientesOcultosParaMim(), guiasDoPaciente(id), carregarPendencias(), tipoDevolutiva()]);
  // Devolutivas: as do histórico (menos as desmarcadas) e a pendência, se houver.
  const agora = new Date().toISOString();
  const devolutivas: DevolutivaDoPaciente[] = atendimentos.data
    .filter((a) => a.tipo?.devolutiva && a.status !== "desmarcado")
    .map((a) => ({ id: a.id, inicio: a.inicio, status: a.status, profissionais: a.profissionais.map((p) => p.profissional.nome), futura: new Date(a.inicio).toISOString() >= agora }));
  const devolutivaPendente = pendencias.find((p) => p.tipo === "devolutiva" && p.paciente.id === id) ?? null;
  const responsaveis: ResponsavelDaFicha[] = vinculos.data.map(({ responsavel: r }) => ({
    id: r.id,
    nome: r.nome,
    cpf: r.cpf,
    email: r.email,
    whatsapp: r.whatsapp,
    foto: r.foto,
    outrosPacientes: r.pacientes.map((p) => p.paciente).filter((p) => p.id !== id),
  }));
  const planoPadraoId = paciente.data.plano_id;
  const planoExigeGuia = !!planos.data.find((p) => p.id === planoPadraoId)?.exige_guia;
  const cores = coresDoStatus(eu?.coresStatus);
  const historico: AtendimentoDoHistorico[] = atendimentos.data.map((a) => ({
    id: a.id,
    inicio: a.inicio,
    fim: a.fim,
    status: a.status,
    motivoDesmarcacao: a.motivo_desmarcacao,
    emSerie: !!a.recorrencia_id,
    profissionais: a.profissionais.map((p) => p.profissional.nome),
    tipo: a.tipo?.nome ?? null,
    // Perfil profissional: a cor segue o status, como no calendário, e o plano não aparece.
    plano: profissional ? null : a.plano,
    cor: profissional ? cores[a.status] : undefined,
    observacoes: a.observacoes[0]?.count ?? 0,
  }));

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6">
      <Link href="/pacientes" className="text-sm text-muted hover:text-foreground">
        ← Pacientes
      </Link>
      <FichaDoPaciente
        paciente={
          profissional
            ? {
                ...paciente.data,
                plano: null,
                pendencias_cadastrais: paciente.data.pendencias_cadastrais.filter((x) => x !== "plano"),
              }
            : paciente.data
        }
        planos={planos.data}
        semPlano={profissional}
        ocultoParaMim={ocultos.has(id)}
        podeGerarGuia={!profissional}
      />
      {/* Guias: todos veem o saldo; gerar, renovar e editar ficam com a recepção e o ADM. */}
      {/* Só quando há guia, o plano padrão do paciente exige ou pediram pelo menu. */}
      {(guias.length > 0 || (!profissional && (planoExigeGuia || novaGuia))) && (
        <GuiasDoPaciente key={novaGuia ? "nova" : "lista"} pacienteId={id} guias={guias} podeEditar={!profissional} planoPadrao={paciente.data.plano_id} gerarAoAbrir={novaGuia} />
      )}
      {(devolutivas.length > 0 || devolutivaPendente) && (
        <DevolutivasDoPaciente
          pacienteId={id}
          devolutivas={devolutivas}
          pendente={devolutivaPendente?.tipo === "devolutiva" ? devolutivaPendente : null}
          tipoDevolutiva={tipoDaDevolutiva}
        />
      )}
      <ResponsaveisDoPaciente pacienteId={id} responsaveis={responsaveis} />
      {arquivos && (
        <section aria-label="Arquivos" className="flex flex-col gap-3 rounded-3xl bg-surface p-5 shadow-sm ring-1 ring-black/5">
          <h2 className="font-semibold">Arquivos</h2>
          <ListaDeArquivos pacienteId={id} arquivos={arquivos} />
        </section>
      )}
      {registros && registros.data.length > 0 && (
        <section aria-label="Registros de atendimento" className="flex flex-col gap-3 rounded-3xl bg-surface p-5 shadow-sm ring-1 ring-black/5">
          <h2 className="font-semibold">Registros de atendimento</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {registros.data.map((r) => (
              <li key={r.id}>
                <Link href={`/atendimento/${r.atendimento_id}?profissional=${r.profissional_id}`} className="flex flex-wrap justify-between gap-x-3 rounded-lg px-2 py-1.5 hover:bg-background">
                  <span className="font-medium">{r.profissional.nome}</span>
                  <span className="text-muted">
                    {dataDaAnamnese.format(new Date(r.atendimento.inicio!))}
                    {r.versao > 1 && ` · versão ${r.versao}`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {anamneses && (
        <section aria-label="Anamneses" className="flex flex-col gap-3 rounded-3xl bg-surface p-5 shadow-sm ring-1 ring-black/5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold">Anamneses</h2>
            {eu?.profissionalId && (
              <Link href={`/anamnese?paciente=${id}`} className="rounded-full bg-black/[0.04] px-4 py-2 text-sm font-medium hover:bg-black/[0.07]">
                Nova anamnese
              </Link>
            )}
          </div>
          {anamneses.data.length === 0 ? (
            <p className="text-sm text-muted">Nenhuma anamnese.</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm">
              {anamneses.data.map((a) => (
                <li key={a.id}>
                  <Link href={`/anamnese/${a.id}`} className="flex flex-wrap justify-between gap-x-3 rounded-lg px-2 py-1.5 hover:bg-background">
                    <span className="font-medium">
                      {a.titulo !== "Anamnese" && `${a.titulo} · `}
                      {a.profissional.nome}
                    </span>
                    <span className="text-muted">
                      {a.salva_em ? dataDaAnamnese.format(new Date(a.salva_em)) : "Em andamento"}
                      {a.versao > 1 && ` · versão ${a.versao}`}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <HistoricoDoPaciente atendimentos={historico} />
    </div>
  );
}
