"use client";

// Pendências (somem sozinhas quando resolvidas) e avisos (marcados como lidos), com
// filtro por profissional.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { FUSO } from "@/lib/agenda/tempo";
import { PainelNovoAtendimento } from "../agenda/painel-novo-atendimento";
import { marcarComoLidas, resolverConflito } from "./actions";
import type { Aviso, Conflito, Pendencia } from "./dados";
import { EstadoVazio } from "@/app/marca";

const dataHora = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const dataCurta = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit", year: "numeric" });
const doAtendimento = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const MOSTRAR = 6;

const cartao = "flex flex-col gap-2 rounded-3xl bg-surface p-5 text-sm shadow-sm ring-1 ring-black/5";
const botaoSecundario = "rounded-full bg-black/[0.04] px-4 py-2 text-sm font-medium hover:bg-black/[0.07] disabled:opacity-50";

type Props = { pendencias: Pendencia[]; avisos: Aviso[]; conflitos: Conflito[]; profissional: boolean; tipoDevolutiva: string | null };

export function ListaDeNotificacoes({ pendencias, avisos, conflitos, profissional, tipoDevolutiva }: Props) {
  const router = useRouter();
  const [filtro, setFiltro] = useState<string | null>(null);
  const [marcando, setMarcando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  // O profissional só recebe as pendências dele: o filtro serve à recepção e ao ADM.
  const profissionais = useMemo(() => {
    const todos = new Map<string, string>();
    for (const p of pendencias) for (const x of p.profissionais) todos.set(x.id, x.nome);
    for (const a of avisos) if (a.profissional) todos.set(a.profissional.id, a.profissional.nome);
    for (const c of conflitos) todos.set(c.profissional.id, c.profissional.nome);
    return [...todos].map(([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [pendencias, avisos, conflitos]);
  const escolhido = profissionais.some((p) => p.id === filtro) ? filtro : null;
  const pendenciasVisiveis = escolhido ? pendencias.filter((p) => p.profissionais.some((x) => x.id === escolhido)) : pendencias;
  const avisosVisiveis = escolhido ? avisos.filter((a) => a.profissional?.id === escolhido) : avisos;
  const conflitosVisiveis = escolhido ? conflitos.filter((c) => c.profissional.id === escolhido) : conflitos;
  const naoLidos = avisosVisiveis.filter((a) => !a.lida);

  async function lidas(ids: string[]) {
    setErro(null);
    const r = await marcarComoLidas(ids).catch(() => ({ ok: false as const, erro: "Falha de conexão." }));
    if (!r.ok) return setErro(r.erro);
    router.refresh();
  }

  if (pendencias.length === 0 && avisos.length === 0 && conflitos.length === 0) {
    return <EstadoVazio ilustracao="personagens">Nenhuma notificação.</EstadoVazio>;
  }

  return (
    <>
      {!profissional && profissionais.length > 0 && (
        // No celular, uma linha só que rola para o lado: com muitos profissionais, quebrar em
        // linhas empurraria as notificações para fora da tela.
        <div role="radiogroup" aria-label="Profissional" className="flex gap-1.5 max-sm:overflow-x-auto max-sm:pb-1 sm:flex-wrap">
          {[{ id: null, nome: "Todos" }, ...profissionais].map((p) => (
            <button
              key={p.id ?? "todos"}
              type="button"
              role="radio"
              aria-checked={escolhido === p.id}
              onClick={() => setFiltro(p.id)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-sm whitespace-nowrap ring-1 transition ${escolhido === p.id ? "bg-surface font-medium shadow-sm ring-black/15" : "text-muted ring-black/5 hover:text-foreground"}`}
            >
              {p.nome}
            </button>
          ))}
        </div>
      )}

      {conflitosVisiveis.length > 0 && <ConflitosDaAgendaAntiga conflitos={conflitosVisiveis} profissional={profissional} />}

      <section aria-label="Pendências" className="flex flex-col gap-3">
        <h2 className="font-semibold">
          Pendências <span className="text-sm font-normal text-muted tabular-nums">{pendenciasVisiveis.length}</span>
        </h2>
        {pendenciasVisiveis.length === 0 ? (
          <p className="text-sm text-muted">Nenhuma pendência.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {pendenciasVisiveis.map((p) => (
              <ItemDaPendencia key={p.chave} pendencia={p} profissional={profissional} podeMarcar={!!tipoDevolutiva} aoMarcar={() => setMarcando(p.paciente.id)} />
            ))}
          </ul>
        )}
      </section>

      {!profissional && (
        <section aria-label="Avisos" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">
              Avisos <span className="text-sm font-normal text-muted tabular-nums">{naoLidos.length} não lidos</span>
            </h2>
            {naoLidos.length > 1 && (
              <button type="button" onClick={() => void lidas(naoLidos.map((a) => a.id))} className={botaoSecundario}>
                Marcar todos como lidos
              </button>
            )}
          </div>
          {erro && (
            <p role="alert" className="text-sm text-danger">
              {erro}
            </p>
          )}
          {avisosVisiveis.length === 0 ? (
            <p className="text-sm text-muted">Nenhum aviso nos últimos 90 dias.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {avisosVisiveis.map((a) => (
                <ItemDoAviso key={a.id} aviso={a} aoLer={() => void lidas([a.id])} />
              ))}
            </ul>
          )}
        </section>
      )}

      {marcando && tipoDevolutiva && <PainelNovoAtendimento inicial={{ pacienteId: marcando, tipoId: tipoDevolutiva }} aoFechar={() => (setMarcando(null), router.refresh())} />}
    </>
  );
}

/** Os motivos de uma devolutiva pendente, por extenso (também na página do paciente). */
export function textoDaDevolutiva(p: Extract<Pendencia, { tipo: "devolutiva" }>) {
  const desde = p.ultima ? "desde a última devolutiva" : "sem devolutiva";
  return p.motivos.map((m) =>
    m === "faltas"
      ? `${plural(p.faltas, "falta", "faltas")} nos últimos 30 dias`
      : m === "atendimentos"
        ? `${plural(p.atendimentos, "atendimento", "atendimentos")} ${desde}`
        : p.ultima
          ? `Última devolutiva em ${dataCurta.format(new Date(p.ultima))}, há mais de 1 mês`
          : "Mais de 1 mês sem devolutiva",
  );
}

function ItemDaPendencia({ pendencia: p, profissional, podeMarcar, aoMarcar }: { pendencia: Pendencia; profissional: boolean; podeMarcar: boolean; aoMarcar: () => void }) {
  const devolutiva = p.tipo === "devolutiva";
  const acabou = p.tipo === "guia" && p.restantes <= 0;
  return (
    <li aria-label={`${devolutiva ? "Devolutiva" : "Guia"}: ${p.paciente.nome}`} className={cartao}>
      <p className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${devolutiva ? "bg-sky-100 text-sky-900" : acabou ? "bg-red-50 text-danger ring-1 ring-red-200" : "bg-amber-100 text-amber-900"}`}>
          {devolutiva ? "Marcar devolutiva" : acabou ? "Guia acabou" : "Guia perto do fim"}
        </span>
        <Link href={`/pacientes/${p.paciente.id}`} className="font-semibold hover:text-accent">
          {p.paciente.nome}
        </Link>
      </p>
      {p.tipo === "devolutiva" ? (
        <ul className="list-inside list-disc text-foreground">
          {textoDaDevolutiva(p).map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      ) : (
        <p>
          {p.plano ? `${p.plano}: ` : ""}
          {p.usadas} de {p.total} sessões usadas
          {p.agendadas > 0 && ` · ${plural(p.agendadas, "agendada", "agendadas")}`}
          {" · "}
          {p.restantes > 0 ? (p.restantes === 1 ? "resta 1" : `restam ${p.restantes}`) : "nenhuma restante"}
        </p>
      )}
      {p.profissionais.length > 0 && <p className="text-muted">{p.profissionais.map((x) => x.nome).join(", ")}</p>}
      <div className="flex flex-wrap gap-2">
        {devolutiva && podeMarcar && (
          <button type="button" onClick={aoMarcar} className="rounded-full bg-accent px-4 py-2 font-medium text-white hover:brightness-110">
            Marcar devolutiva
          </button>
        )}
        {!devolutiva && (
          <Link href={`/pacientes/${p.paciente.id}#guias`} className={botaoSecundario}>
            {profissional ? "Ver a guia" : "Renovar a guia"}
          </Link>
        )}
      </div>
    </li>
  );
}

function ItemDoAviso({ aviso: a, aoLer }: { aviso: Aviso; aoLer: () => void }) {
  const n = a.atendimentos.length;
  const quem = a.autor ?? a.profissional?.nome ?? "Um profissional";
  const paciente = a.paciente?.nome ?? "paciente";
  return (
    <li aria-label={`${a.tipo === "ocultacao" ? "Ocultou" : "Exclusão"}: ${paciente}`} className={`${cartao} ${a.lida ? "opacity-70" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p>
          {!a.lida && <span aria-label="Não lido" className="mr-2 inline-block size-2 rounded-full bg-accent align-middle" />}
          <span className="font-medium">{quem}</span>{" "}
          {a.tipo === "ocultacao" ? (
            <>
              ocultou{" "}
              {a.paciente ? (
                <Link href={`/pacientes/${a.paciente.id}`} className="font-medium hover:text-accent">
                  {paciente}
                </Link>
              ) : (
                paciente
              )}{" "}
              da própria lista{n > 0 ? ` e excluiu ${plural(n, "atendimento", "atendimentos")}` : ""}
            </>
          ) : (
            <>
              excluiu {plural(n, "atendimento", "atendimentos")} de{" "}
              {a.paciente ? (
                <Link href={`/pacientes/${a.paciente.id}`} className="font-medium hover:text-accent">
                  {paciente}
                </Link>
              ) : (
                paciente
              )}
            </>
          )}
        </p>
        <span className="text-xs text-muted">{dataHora.format(new Date(a.criadoEm))}</span>
      </div>
      {a.motivo && <p className="whitespace-pre-wrap text-muted">{a.motivo}</p>}
      {n > 0 && (
        <ul aria-label="Atendimentos" className="flex flex-wrap gap-1.5">
          {a.atendimentos.slice(0, MOSTRAR).map((x) => (
            <li key={x.id} className="rounded-full bg-black/[0.04] px-2.5 py-1 text-xs tabular-nums first-letter:uppercase">
              {doAtendimento.format(new Date(x.inicio)).replace(",", "")}
            </li>
          ))}
          {n > MOSTRAR && <li className="px-1 py-1 text-xs text-muted">e mais {n - MOSTRAR}</li>}
        </ul>
      )}
      {!a.lida && (
        <button type="button" onClick={aoLer} className={`${botaoSecundario} self-start`}>
          Marcar como lido
        </button>
      )}
    </li>
  );
}

const horaCurta = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" });
const faixa = (x: { inicio: string; fim: string }) => `${horaCurta.format(new Date(x.inicio))}–${horaCurta.format(new Date(x.fim))}`;

/** Conflitos com a agenda antiga: quem vem no horário? Os de agora em diante primeiro. */
function ConflitosDaAgendaAntiga({ conflitos, profissional }: { conflitos: Conflito[]; profissional: boolean }) {
  const futuros = conflitos.filter((c) => c.futuro);
  const passados = conflitos.filter((c) => !c.futuro);
  return (
    <section id="agenda-antiga" aria-label="Agenda antiga" className="flex scroll-mt-4 flex-col gap-3">
      <div>
        <h2 className="font-semibold">
          Horários com dois pacientes <span className="text-sm font-normal text-muted tabular-nums">{conflitos.length}</span>
        </h2>
        <p className="text-sm text-muted">
          Na agenda que veio do sistema antigo, {profissional ? "você ficou" : "o profissional ficou"} com dois pacientes no mesmo horário. Marque quem
          realmente vem; pode ser os dois. O atendimento não marcado é excluído (fica guardado, e dá para desfazer).
        </p>
      </div>
      {[
        ["De agora em diante", futuros],
        ["Já passaram", passados],
      ].map(([titulo, lista]) =>
        (lista as Conflito[]).length === 0 ? null : (
          <div key={titulo as string} className="flex flex-col gap-2">
            <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">{titulo as string}</h3>
            <ul className="flex flex-col gap-2">
              {(lista as Conflito[]).map((c) => (
                <ItemDoConflito key={c.chave} conflito={c} mostrarProfissional={!profissional} />
              ))}
            </ul>
          </div>
        ),
      )}
    </section>
  );
}

type Lado = "importado" | "app";

function ItemDoConflito({ conflito: c, mostrarProfissional }: { conflito: Conflito; mostrarProfissional: boolean }) {
  const router = useRouter();
  // Quem vem: um cartão por atendimento; os dois marcados = os dois vêm.
  const [vem, setVem] = useState<Record<Lado, boolean>>({ importado: false, app: false });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const escolha = vem.importado && vem.app ? "ambos" : vem.importado ? "importado" : vem.app ? "app" : null;

  async function confirmar() {
    if (!escolha) return;
    setSalvando(true);
    setErro(null);
    const r = await resolverConflito(c.importado.id, c.doApp.id, escolha).catch(() => ({ ok: false as const, erro: "Falha de conexão." }));
    setSalvando(false);
    if (!r.ok) return setErro(r.erro);
    router.refresh();
  }

  const lados: { lado: Lado; origem: string; a: Conflito["importado"] }[] = [
    { lado: "importado", origem: "Da agenda antiga", a: c.importado },
    { lado: "app", origem: "Marcado no app", a: c.doApp },
  ];

  return (
    <li aria-label={`Conflito: ${c.importado.paciente} e ${c.doApp.paciente}`} className={cartao}>
      <p className="font-medium first-letter:uppercase">
        {doAtendimento.format(new Date(c.importado.inicio)).replace(",", "")}
        {mostrarProfissional && <span className="font-normal text-muted"> · {c.profissional.nome}</span>}
      </p>
      <p className="text-muted">Marque quem vem (pode marcar os dois):</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {lados.map(({ lado, origem, a }) => (
          <label
            key={lado}
            data-lado={lado}
            className={`flex cursor-pointer items-start gap-3 rounded-2xl p-3 ring-1 transition ${vem[lado] ? "bg-accent-soft ring-accent" : "bg-background ring-black/10 hover:ring-black/20"}`}
          >
            <input
              type="checkbox"
              checked={vem[lado]}
              onChange={(e) => setVem({ ...vem, [lado]: e.target.checked })}
              aria-label={`${a.paciente} vem (${origem.toLowerCase()})`}
              className="mt-0.5 size-4 accent-[var(--accent)]"
            />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="font-semibold">{a.paciente}</span>
              <span className="tabular-nums">{faixa(a)}</span>
              <span className={`self-start rounded-full px-2 py-px text-xs font-medium ${lado === "importado" ? "bg-amber-100 text-amber-900" : "bg-sky-100 text-sky-900"}`}>{origem}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="text-xs text-muted">
        {escolha === "ambos"
          ? "Os dois ficam na agenda nesse horário."
          : escolha
            ? "O atendimento não marcado é excluído (fica guardado, e dá para desfazer)."
            : "Nenhum marcado ainda."}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={!escolha || salvando} onClick={() => void confirmar()} className="rounded-full bg-accent px-4 py-2 font-medium text-white hover:brightness-110 disabled:opacity-50">
          {salvando ? "Salvando…" : "Confirmar"}
        </button>
        {erro && (
          <p role="alert" className="text-danger">
            {erro}
          </p>
        )}
      </div>
    </li>
  );
}
