import type { Metadata } from "next";
import { formatarHora, partesNoFuso } from "@/lib/agenda/tempo";
import { ehAdm } from "@/lib/auth/usuario";
import { financeiroLiberado } from "@/lib/financeiro/pin";
import { createClient } from "@/lib/supabase/server";
import { PinDoFinanceiro } from "./pin-do-financeiro";

export const metadata: Metadata = { title: "Financeiro · Nurture" };

export default async function FinanceiroLayout({ children }: LayoutProps<"/financeiro">) {
  // Só a direção (o banco também só deixa a direção ler e alterar o financeiro).
  if (!(await ehAdm())) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
        <p className="text-sm text-muted">O financeiro é restrito à direção.</p>
      </div>
    );
  }
  // PIN a cada entrada na aba. Cada página e cada ação conferem de novo (o layout não
  // impede a página de carregar por baixo).
  if (!(await financeiroLiberado())) {
    const supabase = await createClient();
    const { data: situacao } = await supabase.rpc("pin_financeiro_situacao");
    const data = situacao as { tem_pin: boolean; bloqueado_ate: string | null } | null;
    const bloqueio = data?.bloqueado_ate ? `Muitas tentativas erradas. Tente de novo depois das ${formatarHora(partesNoFuso(data.bloqueado_ate).minutos)}.` : null;
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
        <PinDoFinanceiro temPin={!!data?.tem_pin} bloqueio={bloqueio} />
      </div>
    );
  }
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6">
      {/* Os números ainda estão sendo conferidos (por exemplo, atendimentos sem valor nos totais). */}
      <p role="note" aria-label="Em desenvolvimento" className="rounded-2xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900 ring-1 ring-amber-200">
        <strong className="font-semibold">Em desenvolvimento:</strong> os números desta aba ainda estão sendo conferidos. Use como referência, não como fechamento.
      </p>
      {children}
    </div>
  );
}
