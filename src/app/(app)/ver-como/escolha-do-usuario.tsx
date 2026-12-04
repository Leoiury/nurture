"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { TipoDePessoa } from "@/lib/fotos";
import { paraBusca } from "@/lib/pacientes";
import { FotoDaPessoa } from "../fotos/foto-da-pessoa";
import { definirVerComo } from "./actions";

type Perfil = "adm" | "limitado" | "profissional";

export type UsuarioParaVer = {
  id: string;
  nome: string;
  login: string;
  perfil: Perfil;
  foto: { tipo: TipoDePessoa; id: string; caminho: string | null };
};

const ROTULO: Record<Perfil, string> = { profissional: "Profissionais", limitado: "Recepção", adm: "Administradores" };

export function EscolhaDoUsuario({ usuarios }: { usuarios: UsuarioParaVer[] }) {
  const router = useRouter();
  const [busca, setBusca] = useState("");
  const [entrando, setEntrando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const termo = paraBusca(busca);
  const visiveis = usuarios.filter((u) => !termo || paraBusca(`${u.nome} ${u.login}`).includes(termo));

  async function entrar(id: string) {
    setEntrando(id);
    setErro(null);
    const r = await definirVerComo(id).catch(() => ({ ok: false as const, erro: "Falha de conexão." }));
    if (!r.ok) {
      setEntrando(null);
      return setErro(r.erro);
    }
    router.push("/agenda");
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <input
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        placeholder="Buscar por nome ou login"
        aria-label="Buscar usuário"
        className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft"
      />
      {erro && (
        <p role="alert" className="text-sm text-danger">
          {erro}
        </p>
      )}
      {(["profissional", "limitado", "adm"] as Perfil[]).map((perfil) => {
        const lista = visiveis.filter((u) => u.perfil === perfil);
        if (lista.length === 0) return null;
        return (
          <section key={perfil} aria-label={ROTULO[perfil]} className="flex flex-col gap-2">
            <h2 className="text-xs font-semibold tracking-wide text-muted uppercase">{ROTULO[perfil]}</h2>
            <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface ring-1 ring-black/5">
              {lista.map((u) => (
                <li key={u.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                  <FotoDaPessoa tipo={u.foto.tipo} id={u.foto.id} nome={u.nome} foto={u.foto.caminho} tamanho="p" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{u.nome}</span>
                    <span className="block truncate text-xs text-muted">{u.login}</span>
                  </span>
                  <button
                    type="button"
                    disabled={entrando !== null}
                    aria-label={`Ver como ${u.nome}`}
                    onClick={() => void entrar(u.id)}
                    className="shrink-0 rounded-full bg-black/[0.04] px-3 py-1.5 text-xs font-medium hover:bg-black/[0.07] disabled:opacity-50"
                  >
                    {entrando === u.id ? "Entrando…" : "Ver como"}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {visiveis.length === 0 && <p className="text-sm text-muted">Nenhum usuário encontrado.</p>}
    </div>
  );
}
