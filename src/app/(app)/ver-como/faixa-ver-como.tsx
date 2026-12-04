"use client";

// Faixa no alto da tela enquanto o Desenvolvedor vê o sistema como outro usuário.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { definirVerComo } from "./actions";

const PERFIL = { adm: "administrador", limitado: "recepção", profissional: "profissional" } as const;

export function FaixaVerComo({ nome, perfil }: { nome: string; perfil: keyof typeof PERFIL }) {
  const router = useRouter();
  const [saindo, setSaindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function sair(destino: string) {
    setSaindo(true);
    const r = await definirVerComo(null).catch(() => ({ ok: false as const, erro: "Falha de conexão." }));
    if (!r.ok) {
      setSaindo(false);
      return setErro(r.erro);
    }
    router.push(destino);
    router.refresh();
  }

  return (
    <div role="status" aria-label="Ver como" className="flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-amber-100 px-4 py-1.5 text-sm text-amber-950">
      <span>
        Vendo como <strong className="font-semibold">{nome}</strong> ({PERFIL[perfil]}) · só leitura
      </span>
      {erro && <span className="text-danger">{erro}</span>}
      <span className="flex gap-1">
        <Link href="/notificacoes" className="rounded-full px-2.5 py-0.5 hover:bg-amber-200">
          Propostas
        </Link>
        <button type="button" disabled={saindo} onClick={() => void sair("/ver-como")} className="rounded-full px-2.5 py-0.5 hover:bg-amber-200 disabled:opacity-50">
          Trocar
        </button>
        <button type="button" disabled={saindo} onClick={() => void sair("/agenda")} className="rounded-full bg-amber-950 px-3 py-0.5 font-medium text-amber-50 hover:brightness-125 disabled:opacity-50">
          {saindo ? "Saindo…" : "Sair do modo"}
        </button>
      </span>
    </div>
  );
}
