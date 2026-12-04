"use client";

import { useState } from "react";
import { EditorDeFoto, FotoDaPessoa } from "../../fotos/foto-da-pessoa";
import { PainelDoProfissional, type ProfissionalEditavel } from "../painel-do-profissional";
import { BotaoDeInativar } from "./botao-de-inativar";

export function CabecalhoDoProfissional({ profissional: p, podeEditar, podeTrocarFoto }: { profissional: ProfissionalEditavel & { foto: string | null }; podeEditar: boolean; podeTrocarFoto: boolean }) {
  const [editando, setEditando] = useState(false);
  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          {podeTrocarFoto ? <EditorDeFoto tipo="profissionais" id={p.id} nome={p.nome} foto={p.foto} /> : <FotoDaPessoa tipo="profissionais" id={p.id} nome={p.nome} foto={p.foto} tamanho="g" />}
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">
              {p.nome}
              {!p.ativo && <span className="ml-2 rounded-full bg-black/5 px-2 py-0.5 align-middle text-xs font-normal text-muted">inativo</span>}
            </h1>
            {p.especialidade && <p className="text-sm text-muted">{p.especialidade}</p>}
          </div>
        </div>
        {podeEditar && (
          <div className="flex flex-wrap gap-2">
            <BotaoDeInativar profissional={p} />
            <button type="button" onClick={() => setEditando(true)} className="rounded-full bg-accent px-4 py-2 text-sm font-medium text-white hover:brightness-110">
              Editar
            </button>
          </div>
        )}
      </header>
      {editando && <PainelDoProfissional profissional={p} aoFechar={() => setEditando(false)} />}
    </>
  );
}
