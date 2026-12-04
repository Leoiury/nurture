import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ATENDIMENTOS_SEM_VALOR } from "@/lib/agenda/sem-valor";
import type { ConteudoDoRegistro } from "@/lib/atendimento/conteudo";
import { usuarioAtual } from "@/lib/auth/usuario";
import { createClient } from "@/lib/supabase/server";
import { LARGURA_COM_FOLHA } from "../../../editor-de-texto";
import { ConteudoLido } from "../../leitura";
import { FUSO } from "@/lib/agenda/tempo";
import { DecisaoDaProposta } from "./decisao";

export const metadata: Metadata = { title: "Proposta de registro · Nurture" };

const dataHora = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" });

const SITUACAO = { aprovada: "Aprovada", recusada: "Recusada", desfeita: "Desfeita por quem propôs" } as const;

// Proposta de registro feita no "ver como": o profissional lê e aprova ou recusa; quem propôs pode desfazer.
export default async function PropostaPage({ params }: PageProps<"/atendimento/[id]/proposta/[proposta]">) {
  const { id, proposta: propostaId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id) || !/^[0-9a-f-]{36}$/i.test(propostaId)) notFound();
  const supabase = await createClient();
  const eu = await usuarioAtual();
  const [proposta, atendimento] = await Promise.all([
    supabase
      .from("registros_propostas")
      .select("id, conteudo, finalizar, situacao, proposto_por, proposto_por_nome, atualizado_em, profissional_id, profissional:profissionais(nome)")
      .eq("id", propostaId)
      .eq("atendimento_id", id)
      .maybeSingle(),
    supabase.from(ATENDIMENTOS_SEM_VALOR).select("inicio, fim, paciente:pacientes(id, nome)").eq("id", id).maybeSingle(),
  ]);
  const p = proposta.data;
  const a = atendimento.data;
  if (!p || !a?.paciente) notFound();

  const quemLogou = eu?.vendoComo?.id ?? eu?.id;
  const podeDecidir = !eu?.vendoComo && p.situacao === "pendente" && p.profissional_id === eu?.profissionalId;
  const podeDesfazer = p.situacao === "pendente" && p.proposto_por === quemLogou;
  const conteudo = p.conteudo as unknown as ConteudoDoRegistro;
  const quando = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, dateStyle: "short", timeStyle: "short" }).format(new Date(p.atualizado_em));

  return (
    <>
      <header className="sticky top-0 z-20 flex flex-wrap items-center gap-3 border-b border-border bg-surface/95 px-4 py-3 backdrop-blur sm:px-6">
        <div className="min-w-0 flex-1">
          <Link href={`/pacientes/${a.paciente.id}`} className="block truncate text-lg font-semibold tracking-tight hover:text-accent">
            {a.paciente.nome}
          </Link>
          <p className="text-sm text-muted first-letter:uppercase">{`${dataHora.format(new Date(a.inicio))} – ${hora.format(new Date(a.fim))}`}</p>
        </div>
        <Link href={`/atendimento/${id}`} className="shrink-0 rounded-full bg-black/[0.04] px-4 py-2 text-sm font-medium hover:bg-black/[0.07]">
          Ver o atendimento
        </Link>
      </header>
      <div className={`mx-auto flex w-full flex-col gap-4 px-4 py-6 pb-28 sm:px-6 ${conteudo.modelo === "relatorio" ? LARGURA_COM_FOLHA : "max-w-3xl"}`}>
        <section aria-label="Proposta" className="flex flex-col gap-1 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-950 ring-1 ring-amber-200">
          <p>
            <strong className="font-semibold">Proposta de registro</strong> de {p.proposto_por_nome} (Desenvolvedor), em {quando}, para o registro de{" "}
            {p.profissional.nome}.
          </p>
          <p>
            {p.situacao === "pendente"
              ? `Ao aprovar, este texto vira uma versão do registro de ${p.profissional.nome}${p.finalizar ? " e o atendimento é marcado como atendido" : ""}. Recusar não muda nada.`
              : SITUACAO[p.situacao as keyof typeof SITUACAO]}
          </p>
        </section>
        <ConteudoLido conteudo={conteudo} />
      </div>
      {(podeDecidir || podeDesfazer) && <DecisaoDaProposta atendimentoId={id} propostaId={p.id} podeDecidir={podeDecidir} podeDesfazer={podeDesfazer} />}
    </>
  );
}
