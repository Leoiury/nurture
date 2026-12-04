"use client";

// Editor do modelo do profissional (anamnese ou tópicos do atendimento): adicionar, editar, excluir e
// reordenar perguntas (segurando o ícone à esquerda e arrastando, ou com as setas).
// Cada mudança é gravada na hora; as anamneses já salvas não mudam. "Salvar" grava o que
// ainda estiver sendo digitado e volta.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { adicionarPergunta, editarPergunta, excluirPergunta, reordenarPerguntas, type TipoDeModelo } from "../actions";

type Pergunta = { id: string; texto: string };

const NOVA = "Novo item";

const moverItem = (lista: Pergunta[], de: number, para: number) => {
  const nova = [...lista];
  const [item] = nova.splice(de, 1);
  nova.splice(para, 0, item);
  return nova;
};

const TEXTOS: Record<TipoDeModelo, { titulo: string; acima: string; adicionar: string; rotulo: string; vazio: string; fim: string }> = {
  anamnese: {
    titulo: "Editar anamnese",
    acima: "As perguntas são só suas. As mudanças valem para as próximas anamneses; as já salvas continuam como foram feitas.",
    adicionar: "+ Adicionar pergunta",
    rotulo: "Pergunta",
    vazio: "Nenhuma pergunta ainda.",
    fim: "Campo fixo, sempre no fim da anamnese.",
  },
  atendimento: {
    titulo: "Editar tópicos do atendimento",
    acima: "Os tópicos são só seus. As mudanças valem para os próximos atendimentos; os já salvos continuam como foram feitos.",
    adicionar: "+ Adicionar tópico",
    rotulo: "Tópico",
    vazio: "Nenhum tópico ainda.",
    fim: "Campo fixo, sempre no fim do atendimento.",
  },
};

type EditorProps = { modelo: TipoDeModelo; perguntasIniciais: Pergunta[]; voltar: string };

export function EditorDoModelo({ modelo, perguntasIniciais, voltar }: EditorProps) {
  const textos = TEXTOS[modelo];
  const [perguntas, setPerguntas] = useState(perguntasIniciais);
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [focar, setFocar] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [excluindo, setExcluindo] = useState<string | null>(null);
  const [saindo, setSaindo] = useState(false);
  const router = useRouter();
  const linhas = useRef(new Map<string, HTMLLIElement>());
  // O texto já gravado de cada pergunta, para só gravar o que mudou.
  const gravados = useRef(new Map(perguntasIniciais.map((p) => [p.id, p.texto])));
  const atual = useRef(perguntas);
  useEffect(() => {
    atual.current = perguntas;
  }, [perguntas]);

  useEffect(() => {
    if (!focar) return;
    const campo = linhas.current.get(focar)?.querySelector("input");
    campo?.focus();
    campo?.select();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- só uma vez, depois de a linha nova aparecer
    setFocar(null);
  }, [focar]);

  async function gravarOrdem() {
    const r = await reordenarPerguntas(modelo, atual.current.map((p) => p.id)).catch(() => ({ ok: false as const, erro: "Falha de conexão." }));
    setErro(r.ok ? null : r.erro);
  }

  /** O item novo entra logo abaixo do card em que se clicou (-1: no começo). */
  async function adicionar(depoisDe: number) {
    setErro(null);
    const r = await adicionarPergunta(modelo, NOVA).catch(() => ({ ok: false as const, erro: "Falha de conexão." }));
    if (!r.ok) return setErro(r.erro);
    gravados.current.set(r.id, NOVA);
    const nova = [...atual.current];
    nova.splice(depoisDe + 1, 0, { id: r.id, texto: NOVA });
    atual.current = nova;
    setPerguntas(nova);
    setFocar(r.id);
    // O servidor põe o item novo no fim; fora do fim, grava a posição escolhida.
    if (depoisDe + 1 < nova.length - 1) void gravarOrdem();
  }

  async function renomear(id: string, texto: string): Promise<boolean> {
    if (texto === gravados.current.get(id)) return true;
    const r = await editarPergunta(modelo, id, texto).catch(() => ({ ok: false as const, erro: "Falha de conexão." }));
    if (r.ok) gravados.current.set(id, texto);
    setErro(r.ok ? null : r.erro);
    return r.ok;
  }

  /** Grava o que ainda não foi gravado (o campo em edição) e volta. */
  async function salvarESair() {
    setSaindo(true);
    for (const p of atual.current) {
      if (!(await renomear(p.id, p.texto))) return setSaindo(false);
    }
    router.push(voltar);
  }

  async function excluir(id: string) {
    setExcluindo(id);
    const r = await excluirPergunta(modelo, id).catch(() => ({ ok: false as const, erro: "Falha de conexão." }));
    setExcluindo(null);
    if (!r.ok) return setErro(r.erro);
    setErro(null);
    setPerguntas((lista) => lista.filter((p) => p.id !== id));
  }

  function iniciarArraste(e: PointerEvent<HTMLButtonElement>, id: string) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setArrastando(id);
  }

  // Sobre o meio de outra linha, a pergunta arrastada troca de lugar com ela.
  function acompanharArraste(e: PointerEvent<HTMLButtonElement>) {
    if (!arrastando) return;
    const lista = atual.current;
    const de = lista.findIndex((p) => p.id === arrastando);
    const para = lista.findIndex((p) => {
      const r = linhas.current.get(p.id)?.getBoundingClientRect();
      return !!r && e.clientY >= r.top && e.clientY <= r.bottom;
    });
    if (para < 0 || para === de) return;
    const nova = moverItem(lista, de, para);
    atual.current = nova;
    setPerguntas(nova);
  }

  function terminarArraste() {
    if (!arrastando) return;
    setArrastando(null);
    void gravarOrdem();
  }

  function moverComTeclado(e: React.KeyboardEvent, i: number) {
    const para = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : -1;
    if (para < 0 || para >= perguntas.length) return;
    e.preventDefault();
    const nova = moverItem(perguntas, i, para);
    atual.current = nova;
    setPerguntas(nova);
    void gravarOrdem();
  }

  return (
    <>
      <header className="sticky top-0 z-20 flex flex-wrap items-center gap-3 border-b border-border bg-surface/95 px-4 py-3 backdrop-blur sm:px-6">
        <div className="min-w-0 flex-1">
          <Link href={voltar} className="text-sm text-muted hover:text-foreground">
            ← Voltar
          </Link>
          <h1 className="text-lg font-semibold tracking-tight">{textos.titulo}</h1>
        </div>
        <button
          type="button"
          disabled={saindo}
          onClick={() => void salvarESair()}
          className="shrink-0 rounded-full bg-accent px-5 py-2 text-sm font-medium text-white transition hover:brightness-110 disabled:opacity-60"
        >
          {saindo ? "Salvando…" : "Salvar"}
        </button>
      </header>

      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6 sm:px-6">
        <p className="text-sm text-muted">{textos.acima} Cada mudança já é salva na hora.</p>
        {erro && (
          <p role="alert" className="text-sm text-danger">
            {erro}
          </p>
        )}
        {perguntas.length === 0 && (
          <div className="flex flex-col items-center gap-3 rounded-3xl bg-surface p-5 text-sm text-muted shadow-sm ring-1 ring-black/5">
            <p>{textos.vazio}</p>
            <BotaoAdicionar texto={textos.adicionar} aoClicar={() => void adicionar(-1)} />
          </div>
        )}

        <ul aria-label={`${textos.rotulo}s`} className="flex flex-col gap-7">
          {perguntas.map((p, i) => (
            <li
              key={p.id}
              ref={(el) => {
                if (el) linhas.current.set(p.id, el);
                else linhas.current.delete(p.id);
              }}
              className={`relative flex items-start gap-2 rounded-3xl bg-surface p-4 pb-6 shadow-sm ring-1 ring-black/5 ${arrastando === p.id ? "opacity-70 shadow-lg ring-accent" : ""}`}
            >
              <button
                type="button"
                aria-label={`Reordenar: ${p.texto}`}
                title="Segure e arraste para reordenar"
                onPointerDown={(e) => iniciarArraste(e, p.id)}
                onPointerMove={acompanharArraste}
                onPointerUp={terminarArraste}
                onPointerCancel={terminarArraste}
                onKeyDown={(e) => moverComTeclado(e, i)}
                className="mt-1.5 shrink-0 cursor-grab touch-none rounded-md p-1 text-muted hover:bg-background active:cursor-grabbing"
              >
                <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden>
                  {[3, 7, 11].flatMap((y) => [4.5, 9.5].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.2" />))}
                </svg>
              </button>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <input
                  value={p.texto}
                  aria-label={`${textos.rotulo} ${i + 1}`}
                  onChange={(e) => setPerguntas((lista) => lista.map((x) => (x.id === p.id ? { ...x, texto: e.target.value } : x)))}
                  onBlur={(e) => void renomear(p.id, e.target.value)}
                  className="w-full rounded-lg border border-transparent bg-transparent px-2 py-1 font-semibold outline-none hover:border-border focus:border-accent focus:ring-2 focus:ring-accent-soft"
                />
                <div aria-hidden className="h-14 rounded-xl border border-dashed border-border" />
              </div>
              <button
                type="button"
                disabled={excluindo === p.id}
                aria-label={`Excluir: ${p.texto}`}
                title={`Excluir ${textos.rotulo.toLowerCase()}`}
                onClick={() => void excluir(p.id)}
                className="mt-1 shrink-0 rounded-full px-2 py-1 text-muted hover:bg-red-50 hover:text-danger disabled:opacity-50"
              >
                ✕
              </button>
              <div className="absolute inset-x-0 -bottom-3 flex justify-center">
                <BotaoAdicionar texto={textos.adicionar} aoClicar={() => void adicionar(i)} />
              </div>
            </li>
          ))}
        </ul>

        <section aria-label="Observações" className="flex flex-col gap-2 rounded-3xl bg-black/[0.03] p-4 pl-11">
          <p className="font-semibold text-muted">Observações</p>
          <div aria-hidden className="h-14 rounded-xl border border-dashed border-border" />
          <p className="text-xs text-muted">{textos.fim}</p>
        </section>
      </div>
    </>
  );
}

function BotaoAdicionar({ texto, aoClicar }: { texto: string; aoClicar: () => void }) {
  return (
    <button
      type="button"
      onClick={aoClicar}
      className="rounded-full bg-surface px-3 py-1 text-xs font-medium text-accent shadow-sm ring-1 ring-accent/30 transition hover:bg-accent-soft"
    >
      {texto}
    </button>
  );
}
