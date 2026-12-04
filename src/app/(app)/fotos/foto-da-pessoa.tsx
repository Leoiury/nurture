"use client";

// Foto de uma pessoa (ou as iniciais, quando não há foto) e o botão que troca ou remove a foto.
// A imagem é recortada em quadrado e reduzida no navegador antes de subir.

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { BUCKET_DE_FOTOS, enderecoDaFoto, iniciais, type TipoDePessoa } from "@/lib/fotos";
import { createClient } from "@/lib/supabase/client";
import { ITEM_DO_MENU, MenuSuspenso } from "../atendimento/menu-suspenso";

const LADO_DA_FOTO = 400;
const TAMANHOS = { p: "size-8 text-xs", m: "size-12 text-base", g: "size-20 text-2xl" } as const;

type Pessoa = { tipo: TipoDePessoa; id: string; nome: string; foto: string | null };

export function FotoDaPessoa({ tipo, id, nome, foto, tamanho = "m" }: Pessoa & { tamanho?: keyof typeof TAMANHOS }) {
  const [falhou, setFalhou] = useState<string | null>(null);
  const classes = `${TAMANHOS[tamanho]} shrink-0 rounded-full`;
  if (foto && falhou !== foto) {
    // eslint-disable-next-line @next/next/no-img-element -- link temporário do Storage, fora do otimizador de imagens
    return <img src={enderecoDaFoto(tipo, id, foto)} alt={`Foto de ${nome}`} onError={() => setFalhou(foto)} className={`${classes} bg-black/5 object-cover`} />;
  }
  return (
    <span aria-hidden className={`${classes} inline-flex select-none items-center justify-center bg-accent-soft font-semibold text-accent`}>
      {iniciais(nome)}
    </span>
  );
}

/** Recorta o centro da imagem em quadrado e reduz para JPEG. */
async function prepararFoto(arquivo: File): Promise<Blob> {
  const imagem = await createImageBitmap(arquivo);
  const lado = Math.min(imagem.width, imagem.height);
  const saida = Math.min(LADO_DA_FOTO, lado);
  const tela = document.createElement("canvas");
  tela.width = saida;
  tela.height = saida;
  const contexto = tela.getContext("2d")!;
  contexto.fillStyle = "#fff";
  contexto.fillRect(0, 0, saida, saida);
  contexto.drawImage(imagem, (imagem.width - lado) / 2, (imagem.height - lado) / 2, lado, lado, 0, 0, saida, saida);
  imagem.close();
  return new Promise((resolver, rejeitar) => tela.toBlob((b) => (b ? resolver(b) : rejeitar(new Error("sem imagem"))), "image/jpeg", 0.85));
}

export function EditorDeFoto({ tamanho = "g", ...pessoa }: Pessoa & { tamanho?: keyof typeof TAMANHOS }) {
  const router = useRouter();
  const entrada = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function definir(caminho: string | null) {
    const { error } = await createClient().rpc("definir_foto", { p_tipo: pessoa.tipo, p_id: pessoa.id, p_caminho: caminho as string });
    if (error) throw new Error(error.message);
  }

  async function enviar(arquivo: File) {
    setErro(null);
    if (!arquivo.type.startsWith("image/")) return setErro("Escolha uma imagem (JPG, PNG ou WebP).");
    setEnviando(true);
    try {
      const foto = await prepararFoto(arquivo).catch(() => {
        throw new Error("Não foi possível abrir esta imagem. Tente uma foto em JPG ou PNG.");
      });
      const caminho = `${pessoa.tipo}/${pessoa.id}/${crypto.randomUUID()}.jpg`;
      const { error } = await createClient().storage.from(BUCKET_DE_FOTOS).upload(caminho, foto, { contentType: "image/jpeg", upsert: false });
      if (error) throw new Error("Não foi possível enviar a foto.");
      await definir(caminho);
      router.refresh();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha de conexão.");
    } finally {
      setEnviando(false);
      if (entrada.current) entrada.current.value = "";
    }
  }

  async function remover() {
    setErro(null);
    setEnviando(true);
    try {
      await definir(null);
      router.refresh();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha de conexão.");
    } finally {
      setEnviando(false);
    }
  }

  const foto = <FotoDaPessoa {...pessoa} tamanho={tamanho} />;
  const anel = "rounded-full outline-none ring-offset-2 hover:ring-2 hover:ring-accent-soft focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60";
  return (
    <div className="relative flex shrink-0 flex-col items-start gap-1">
      <input
        ref={entrada}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label={`Escolher foto de ${pessoa.nome}`}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const arquivo = e.target.files?.[0];
          if (arquivo) void enviar(arquivo);
        }}
      />
      {pessoa.foto ? (
        <MenuSuspenso rotulo={`Foto de ${pessoa.nome}`} estilo={`block ${anel}`} conteudoDoBotao={foto} aEsquerda>
          <button type="button" role="menuitem" disabled={enviando} onClick={() => entrada.current?.click()} className={ITEM_DO_MENU}>
            Trocar foto
          </button>
          <button type="button" role="menuitem" disabled={enviando} onClick={() => void remover()} className={`${ITEM_DO_MENU} text-danger`}>
            Remover foto
          </button>
        </MenuSuspenso>
      ) : (
        <button type="button" disabled={enviando} aria-label={`Adicionar foto de ${pessoa.nome}`} title="Adicionar foto" onClick={() => entrada.current?.click()} className={`group relative block ${anel}`}>
          {foto}
          <span aria-hidden className="absolute -bottom-0.5 -right-0.5 inline-flex size-5 items-center justify-center rounded-full bg-surface text-xs text-muted shadow ring-1 ring-black/10 group-hover:text-accent">
            +
          </span>
        </button>
      )}
      {enviando && <span className="text-xs text-muted">Enviando…</span>}
      {erro && (
        <span role="alert" className="max-w-56 text-xs text-danger">
          {erro}
        </span>
      )}
    </div>
  );
}
