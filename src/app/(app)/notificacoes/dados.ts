import "server-only";
import { createClient } from "@/lib/supabase/server";

// Notificações: avisos (o que aconteceu, para a recepção e o ADM: exclusões feitas por
// profissionais) e pendências (o que está em aberto: guia perto do fim, devolutiva a
// marcar), calculadas no banco e resolvidas sozinhas.

export type Aviso = {
  id: string;
  tipo: "exclusao" | "ocultacao";
  criadoEm: string;
  autor: string | null;
  profissional: { id: string; nome: string } | null;
  paciente: { id: string; nome: string } | null;
  motivo: string | null;
  atendimentos: { id: string; inicio: string }[];
  lida: boolean;
};

export type MotivoDaDevolutiva = "faltas" | "atendimentos" | "mes";

export type Pendencia =
  | {
      tipo: "devolutiva";
      chave: string;
      paciente: { id: string; nome: string };
      profissionais: { id: string; nome: string }[];
      motivos: MotivoDaDevolutiva[];
      faltas: number;
      atendimentos: number;
      ultima: string | null;
    }
  | {
      tipo: "guia";
      chave: string;
      paciente: { id: string; nome: string };
      profissionais: { id: string; nome: string }[];
      plano: string | null;
      total: number;
      usadas: number;
      agendadas: number;
      restantes: number;
    };

/** Avisos dos últimos 90 dias. */
const JANELA_DOS_AVISOS = 90;

export async function carregarPendencias(): Promise<Pendencia[]> {
  const supabase = await createClient();
  const [pendencias, profissionais] = await Promise.all([supabase.rpc("pendencias"), supabase.from("profissionais").select("id, nome")]);
  if (pendencias.error || profissionais.error) throw new Error("Não foi possível carregar as notificações.");
  const nome = new Map(profissionais.data.map((p) => [p.id, p.nome]));
  return pendencias.data
    .map((p) => {
      const comum = {
        chave: p.chave,
        paciente: { id: p.paciente_id, nome: p.paciente_nome },
        profissionais: p.profissionais
          .map((id) => ({ id, nome: nome.get(id) ?? "Profissional" }))
          .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
      };
      const d = p.detalhe as Record<string, unknown>;
      return p.tipo === "guia"
        ? {
            ...comum,
            tipo: "guia" as const,
            plano: (d.plano as string | null) ?? null,
            total: Number(d.total),
            usadas: Number(d.usadas),
            agendadas: Number(d.agendadas),
            restantes: Number(d.restantes),
          }
        : {
            ...comum,
            tipo: "devolutiva" as const,
            motivos: (d.motivos as MotivoDaDevolutiva[]) ?? [],
            faltas: Number(d.faltas),
            atendimentos: Number(d.atendimentos),
            ultima: (d.ultima as string | null) ?? null,
          };
    })
    .sort((a, b) => a.paciente.nome.localeCompare(b.paciente.nome, "pt-BR"));
}

async function carregarAvisos(): Promise<Aviso[]> {
  const supabase = await createClient();
  const desde = new Date(Date.now() - JANELA_DOS_AVISOS * 86_400_000).toISOString();
  // Para o profissional, o banco não devolve avisos.
  const { data, error } = await supabase
    .from("notificacoes")
    .select("id, tipo, criado_em, autor_nome, motivo, atendimentos, paciente:pacientes(id, nome), profissional:profissionais(id, nome), lidas:notificacoes_lidas(usuario_id)")
    .gte("criado_em", desde)
    .order("criado_em", { ascending: false })
    .limit(500);
  if (error) throw new Error("Não foi possível carregar as notificações.");
  return data.map((n) => ({
    id: n.id,
    tipo: n.tipo as Aviso["tipo"],
    criadoEm: n.criado_em,
    autor: n.autor_nome,
    profissional: n.profissional,
    paciente: n.paciente,
    motivo: n.motivo,
    atendimentos: n.atendimentos as Aviso["atendimentos"],
    // As lidas só voltam as do próprio usuário (RLS).
    lida: n.lidas.length > 0,
  }));
}

/**
 * Conflito com a agenda antiga: um atendimento importado do sistema anterior e um marcado
 * no app, com o mesmo profissional ao mesmo tempo (pacientes diferentes). Alguém confirma
 * quem vem. O profissional só recebe os dele.
 */
export type Conflito = {
  chave: string;
  profissional: { id: string; nome: string };
  importado: { id: string; paciente: string; inicio: string; fim: string };
  doApp: { id: string; paciente: string; inicio: string; fim: string };
  /** Ainda não terminou (os que já passaram aparecem separados). */
  futuro: boolean;
};

async function carregarConflitos(): Promise<Conflito[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("conflitos_da_agenda_antiga");
  if (error) throw new Error("Não foi possível carregar as notificações.");
  const agora = Date.now();
  return data.map((c) => ({
    chave: `${c.importado_id}|${c.app_id}`,
    profissional: { id: c.profissional_id, nome: c.profissional_nome },
    importado: { id: c.importado_id, paciente: c.importado_paciente, inicio: c.importado_inicio, fim: c.importado_fim },
    doApp: { id: c.app_id, paciente: c.app_paciente, inicio: c.app_inicio, fim: c.app_fim },
    futuro: new Date(c.importado_fim).getTime() >= agora,
  }));
}

export async function carregarNotificacoes() {
  const [pendencias, avisos, conflitos] = await Promise.all([carregarPendencias(), carregarAvisos(), carregarConflitos()]);
  return { pendencias, avisos, conflitos };
}

/** Para a contagem no menu (pendências, conflitos e avisos não lidos) e o pedido de ajuda. */
export async function contarNotificacoes(): Promise<{ total: number; conflitos: number }> {
  const { pendencias, avisos, conflitos } = await carregarNotificacoes();
  return { total: pendencias.length + conflitos.length + avisos.filter((a) => !a.lida).length, conflitos: conflitos.length };
}
