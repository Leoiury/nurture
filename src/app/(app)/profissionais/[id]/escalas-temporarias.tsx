"use client";

// Alterações temporárias da escala (o "recesso por profissional"): férias, licença ou
// outro horário num período. Valem no lugar da escala semanal nesses dias. Os
// atendimentos já marcados que caem fora não mudam sozinhos: a lista fica à vista até
// serem revisados na agenda.

import Link from "next/link";
import { useEffect, useState } from "react";
import { ESCALA_PADRAO, NOMES_DOS_DIAS, ORDEM_DOS_DIAS, type Escala, type EscalaTemporaria } from "@/lib/agenda/escala";
import { formatarHora, nomeCurtoDoDia, partesNoFuso } from "@/lib/agenda/tempo";
import { excluirEscalaTemporaria, salvarEscalaTemporaria, type AtendimentoForaDaEscala } from "../actions";
import { EditorDeDias } from "./escala-do-profissional";

const data = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const periodo = (t: { inicio: string; fim: string }) => (t.inicio === t.fim ? data(t.inicio) : `${data(t.inicio)} a ${data(t.fim)}`);

function resumo(escala: Escala): string {
  const dias = ORDEM_DOS_DIAS.filter((d) => escala[d]?.length);
  if (dias.length === 0) return "Sem atendimentos no período";
  return dias.map((d) => `${NOMES_DOS_DIAS[d].slice(0, 3)} ${escala[d]!.map((i) => `${formatarHora(i.inicio)}–${formatarHora(i.fim)}`).join(", ")}`).join(" · ");
}

function quando(inicio: string) {
  const p = partesNoFuso(inicio);
  return `${nomeCurtoDoDia(p.data)} ${data(p.data).slice(0, 5)} ${formatarHora(p.minutos)}`;
}

/** Lista dos atendimentos marcados fora da escala, com o atalho para o dia na agenda. */
export function ListaForaDaEscala({ lista }: { lista: AtendimentoForaDaEscala[] }) {
  return (
    <ul className="flex flex-col gap-1">
      {lista.map((a) => (
        <li key={a.id}>
          <Link href={`/agenda?dia=${partesNoFuso(a.inicio).data}`} className="hover:underline">
            <span className="tabular-nums">{quando(a.inicio)}</span> · {a.paciente ?? "Sem paciente"}
          </Link>
        </li>
      ))}
    </ul>
  );
}

type Props = {
  profissionalId: string;
  semanal: Escala | null;
  temporarias: EscalaTemporaria[];
  /** Atendimentos marcados fora da escala, por alteração (só as atuais e futuras). */
  foraDaEscala: Record<string, AtendimentoForaDaEscala[]>;
  hoje: string;
  podeEditar: boolean;
};

export function EscalasTemporarias({ profissionalId, semanal, temporarias, foraDaEscala, hoje, podeEditar }: Props) {
  const [editando, setEditando] = useState<EscalaTemporaria | "nova" | null>(null);
  const [verAnteriores, setVerAnteriores] = useState(false);
  const atuais = temporarias.filter((t) => t.fim >= hoje);
  const anteriores = temporarias.filter((t) => t.fim < hoje).toReversed();
  const exibidas = verAnteriores ? [...atuais, ...anteriores] : atuais;

  return (
    <section className="flex flex-col gap-3 rounded-3xl bg-surface p-5 shadow-sm ring-1 ring-black/5" aria-label="Alterações temporárias da escala">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Alterações temporárias da escala</h2>
          <p className="text-xs text-muted">Férias, licença ou outro horário num período: valem no lugar da escala semanal.</p>
        </div>
        {podeEditar && (
          <button type="button" onClick={() => setEditando("nova")} className="shrink-0 rounded-full bg-black/[0.04] px-3 py-1.5 text-sm font-medium hover:bg-black/[0.07]">
            + Nova alteração
          </button>
        )}
      </div>
      {exibidas.length === 0 && <p className="text-sm text-muted">Nenhuma alteração atual ou futura.</p>}
      <ul className="flex flex-col gap-2">
        {exibidas.map((t) => {
          const fora = foraDaEscala[t.id] ?? [];
          return (
            <li key={t.id} aria-label={`${t.motivo}, ${periodo(t)}`} className={`flex flex-col gap-1.5 rounded-2xl bg-black/[0.03] px-4 py-3 text-sm ${t.fim < hoje ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p>
                  <span className="font-medium">{t.motivo}</span> <span className="text-muted">· {periodo(t)}</span>
                  {t.inicio <= hoje && hoje <= t.fim && <span className="ml-2 rounded-full bg-amber-100 px-2 py-px text-[11px] font-medium text-amber-900">Valendo agora</span>}
                </p>
                {podeEditar && t.fim >= hoje && (
                  <button type="button" onClick={() => setEditando(t)} className="text-xs text-accent hover:underline">
                    Editar
                  </button>
                )}
              </div>
              <p className="text-xs text-muted">{resumo(t.escala)}</p>
              {fora.length > 0 && (
                <div role="note" aria-label="Atendimentos fora da escala" className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <p className="mb-1 font-medium">
                    {fora.length === 1 ? "1 atendimento marcado fica" : `${fora.length} atendimentos marcados ficam`} fora desta escala. Revise na agenda (nada muda sozinho):
                  </p>
                  <ListaForaDaEscala lista={fora} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {anteriores.length > 0 && (
        <button type="button" onClick={() => setVerAnteriores(!verAnteriores)} className="self-start text-xs text-muted hover:text-foreground">
          {verAnteriores ? "Esconder as anteriores" : `Ver anteriores (${anteriores.length})`}
        </button>
      )}
      {editando && (
        <PainelDaTemporaria
          profissionalId={profissionalId}
          semanal={semanal}
          atual={editando === "nova" ? null : editando}
          hoje={hoje}
          aoFechar={() => setEditando(null)}
        />
      )}
    </section>
  );
}

const entrada = "w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-accent";
const MOTIVOS = ["Férias", "Licença", "Outro horário"];

function PainelDaTemporaria({ profissionalId, semanal, atual, hoje, aoFechar }: { profissionalId: string; semanal: Escala | null; atual: EscalaTemporaria | null; hoje: string; aoFechar: () => void }) {
  const [inicio, setInicio] = useState(atual?.inicio ?? hoje);
  const [fim, setFim] = useState(atual?.fim ?? hoje);
  const [motivo, setMotivo] = useState(atual?.motivo ?? "Férias");
  const [semHorario, setSemHorario] = useState(atual ? ORDEM_DOS_DIAS.every((d) => !atual.escala[d]?.length) : true);
  const [dias, setDias] = useState<Escala>(() => structuredClone(atual && !ORDEM_DOS_DIAS.every((d) => !atual.escala[d]?.length) ? atual.escala : (semanal ?? ESCALA_PADRAO)));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  // Depois de salvar: os atendimentos marcados que ficaram fora (para revisar).
  const [fora, setFora] = useState<AtendimentoForaDaEscala[] | null>(null);

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") aoFechar();
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [aoFechar]);

  async function salvar() {
    setSalvando(true);
    setErro(null);
    const r = await salvarEscalaTemporaria({ id: atual?.id, profissionalId, inicio, fim, motivo, escala: semHorario ? {} : dias }).catch(() => ({ ok: false as const, erro: "Falha de conexão." }));
    setSalvando(false);
    if (!r.ok) return setErro(r.erro);
    if (r.foraDaEscala.length === 0) return aoFechar();
    setFora(r.foraDaEscala);
  }

  async function excluir() {
    if (!atual) return;
    setSalvando(true);
    const r = await excluirEscalaTemporaria(atual.id).catch(() => ({ ok: false as const, erro: "Falha de conexão." }));
    setSalvando(false);
    if (!r.ok) return setErro(r.erro);
    aoFechar();
  }

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/20" onClick={aoFechar} aria-hidden />
      <aside role="dialog" aria-modal="true" aria-label="Alteração temporária da escala" className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col bg-surface shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-4">
          <h2 className="text-lg font-semibold">{atual ? "Editar alteração" : "Nova alteração da escala"}</h2>
          <button type="button" onClick={aoFechar} className="rounded-full px-2 py-1 text-muted hover:bg-background" aria-label="Fechar">
            ✕
          </button>
        </div>
        {fora ? (
          <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-5 py-4 text-sm">
            <p role="status" className="font-medium">
              Alteração salva.
            </p>
            <div className="rounded-xl bg-amber-50 px-3 py-2 text-amber-900">
              <p className="mb-2">
                {fora.length === 1 ? "1 atendimento já marcado fica" : `${fora.length} atendimentos já marcados ficam`} fora da nova escala. Eles continuam na agenda como
                estão: revise cada um (desmarcar ou mover). A lista também fica na página do profissional.
              </p>
              <ListaForaDaEscala lista={fora} />
            </div>
            <button type="button" onClick={aoFechar} className="self-end rounded-full bg-accent px-5 py-2 text-sm font-medium text-white hover:brightness-110">
              Entendi
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-medium">De</span>
                  <input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} className={entrada} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-medium">Até</span>
                  <input type="date" value={fim} min={inicio} onChange={(e) => setFim(e.target.value)} className={entrada} />
                </label>
              </div>
              <label className="flex flex-col gap-1">
                <span className="font-medium">Motivo</span>
                <input value={motivo} onChange={(e) => setMotivo(e.target.value)} list="motivos-da-escala" className={entrada} />
                <datalist id="motivos-da-escala">
                  {MOTIVOS.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </label>
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1 font-medium">No período</legend>
                <label className="flex items-center gap-2">
                  <input type="radio" name="tipo-da-alteracao" checked={semHorario} onChange={() => setSemHorario(true)} />
                  Não atende (férias, licença)
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" name="tipo-da-alteracao" checked={!semHorario} onChange={() => setSemHorario(false)} />
                  Atende em outro horário
                </label>
              </fieldset>
              {!semHorario && <EditorDeDias dias={dias} aoMudar={setDias} />}
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3">
              {erro && (
                <p role="alert" className="mr-auto w-full text-sm text-danger">
                  {erro}
                </p>
              )}
              {atual &&
                (confirmarExclusao ? (
                  <button type="button" disabled={salvando} onClick={() => void excluir()} className="mr-auto rounded-full bg-danger px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
                    Confirmar exclusão
                  </button>
                ) : (
                  <button type="button" onClick={() => setConfirmarExclusao(true)} className="mr-auto rounded-full px-3 py-2 text-sm text-danger hover:bg-danger/10">
                    Excluir alteração
                  </button>
                ))}
              <button type="button" onClick={aoFechar} className="rounded-full bg-black/[0.04] px-4 py-2 text-sm font-medium hover:bg-black/[0.07]">
                Cancelar
              </button>
              <button
                type="button"
                disabled={salvando}
                onClick={() => void salvar()}
                className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-white hover:brightness-110 disabled:opacity-50"
              >
                {salvando ? "Salvando…" : "Salvar alteração"}
              </button>
            </div>
          </>
        )}
      </aside>
    </>
  );
}
