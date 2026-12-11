import type { Metadata } from "next";
import Link from "next/link";
import { LogoVertical, TelaDaMarca } from "./marca";

export const metadata: Metadata = { title: "Página não encontrada · Nurture" };

// Endereço que não existe, ou atendimento/anamnese que não existe mais (ou que a pessoa não pode ver).
export default function NaoEncontrada() {
  return (
    <TelaDaMarca>
      <LogoVertical className="mx-auto h-auto w-40" />
      <h1 className="mt-6 text-center text-lg font-semibold">Página não encontrada</h1>
      <p className="mt-2 text-center text-sm text-muted">O endereço não existe, o item foi excluído ou você não tem acesso a ele.</p>
      <Link href="/agenda" className="mx-auto mt-6 block w-fit rounded-full bg-accent px-5 py-2 text-sm font-medium text-white hover:brightness-110">
        Voltar para a agenda
      </Link>
    </TelaDaMarca>
  );
}
