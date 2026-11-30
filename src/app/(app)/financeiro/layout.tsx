import type { Metadata } from "next";
import { ehAdm } from "@/lib/auth/usuario";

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
