"use client";

import { useState, useTransition } from "react";
import { criarPin, digitarPin, esqueciPin, type RespostaDoPin } from "./pin-actions";

const campoDoPin =
  "w-full rounded-2xl border border-border bg-surface px-3 py-3 text-center font-mono text-2xl tracking-[0.5em] outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft";
const campo = "w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft";

const soNumeros = (v: string) => v.replace(/\D/g, "").slice(0, 6);

function CampoDoPin({ rotulo, valor, mudar, foco }: { rotulo: string; valor: string; mudar: (v: string) => void; foco?: boolean }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold tracking-wide text-muted uppercase">{rotulo}</span>
      <input
        type="password"
        inputMode="numeric"
        pattern="[0-9]{6}"
        maxLength={6}
        autoComplete="off"
        autoFocus={foco}
        required
        value={valor}
        onChange={(e) => mudar(soNumeros(e.target.value))}
        className={campoDoPin}
      />
    </label>
  );
}

/**
 * Tela que aparece no lugar do financeiro até a pessoa digitar o PIN (a cada entrada na aba).
 * Sem PIN ainda: cria um. Esqueceu: confere a senha do login e cria outro.
 */
export function PinDoFinanceiro({ temPin, bloqueio }: { temPin: boolean; bloqueio: string | null }) {
  const [modo, setModo] = useState<"digitar" | "criar" | "esqueci">(temPin ? "digitar" : "criar");
  const [pin, setPin] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(bloqueio);
  const [aviso, setAviso] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();

  function enviar(acao: () => Promise<RespostaDoPin>, depois?: () => void) {
    setErro(null);
    setAviso(null);
    iniciar(async () => {
      const r = await acao();
      if (!r.ok) {
        setErro(r.erro);
        setPin("");
        setConfirmacao("");
        return;
      }
      // Ao abrir, o cookie novo já faz a página carregar o financeiro.
      depois?.();
    });
  }

  function mudarPin(v: string) {
    setPin(v);
    // Digitou os 6 números: confere sem precisar apertar o botão.
    if (modo === "digitar" && v.length === 6 && !enviando) enviar(() => digitarPin(v));
  }

  const titulo = modo === "criar" ? "Crie o PIN do financeiro" : modo === "esqueci" ? "Esqueci o PIN" : "Financeiro protegido";
  const explicacao =
    modo === "criar"
      ? "Escolha 6 números. Eles serão pedidos toda vez que você entrar no financeiro. O PIN é só seu (cada login tem o próprio)."
      : modo === "esqueci"
        ? "Digite a senha que você usa para entrar no Nurture. O PIN atual é apagado e você cria outro."
        : "Digite o seu PIN de 6 números para ver o financeiro.";

  return (
    <section aria-label="PIN do financeiro" className="mx-auto mt-6 flex w-full max-w-sm flex-col gap-4 rounded-3xl bg-surface p-6 shadow-sm ring-1 ring-black/5">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="grid size-11 place-items-center rounded-full bg-accent-soft text-accent" aria-hidden>
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
            <rect x="4" y="9" width="12" height="8" rx="2" stroke="currentColor" strokeWidth="1.5" />
            <path d="M7 9V6.5a3 3 0 0 1 6 0V9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </span>
        <h1 className="text-lg font-semibold">{titulo}</h1>
        <p className="text-sm text-muted">{explicacao}</p>
      </div>

      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (modo === "digitar") enviar(() => digitarPin(pin));
          else if (modo === "criar") enviar(() => criarPin(pin, confirmacao));
          else
            enviar(
              () => esqueciPin(senha),
              () => {
                setSenha("");
                setModo("criar");
                setAviso("Senha conferida. Agora crie o novo PIN.");
              },
            );
        }}
      >
        {modo === "esqueci" ? (
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold tracking-wide text-muted uppercase">Senha do login</span>
            <input type="password" autoComplete="current-password" autoFocus required value={senha} onChange={(e) => setSenha(e.target.value)} className={campo} />
          </label>
        ) : (
          <>
            <CampoDoPin rotulo={modo === "criar" ? "Novo PIN" : "PIN"} valor={pin} mudar={mudarPin} foco />
            {modo === "criar" && <CampoDoPin rotulo="Repita o PIN" valor={confirmacao} mudar={setConfirmacao} />}
          </>
        )}

        {erro && (
          <p role="alert" className="text-center text-sm text-danger">
            {erro}
          </p>
        )}
        {aviso && !erro && (
          <p role="status" className="text-center text-sm text-accent">
            {aviso}
          </p>
        )}

        <button type="submit" disabled={enviando} className="rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white hover:brightness-110 disabled:opacity-50">
          {enviando ? "Conferindo…" : modo === "criar" ? "Criar PIN e entrar" : modo === "esqueci" ? "Conferir senha" : "Entrar"}
        </button>
      </form>

      {modo === "digitar" && (
        <button type="button" onClick={() => { setModo("esqueci"); setErro(null); setPin(""); }} className="self-center text-xs text-muted underline-offset-2 hover:text-foreground hover:underline">
          Esqueci o PIN
        </button>
      )}
      {modo === "esqueci" && (
        <button type="button" onClick={() => { setModo("digitar"); setErro(null); }} className="self-center text-xs text-muted underline-offset-2 hover:text-foreground hover:underline">
          Voltar
        </button>
      )}
    </section>
  );
}
