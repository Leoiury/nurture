"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { trancarFinanceiro } from "./pin-actions";

const noFinanceiro = (caminho: string) => /^\/financeiro(\/|$)/.test(caminho);

/**
 * PIN a cada entrada na aba: ao sair do financeiro, tranca. Também ao abrir outra tela do
 * zero (link direto, recarregar) com uma sessão ainda aberta, avisada pelo cookie
 * "nurture-financeiro-aberto" (o código da sessão em si fica num cookie que a tela não lê).
 */
export function TrancaDoFinanceiro() {
  const caminho = usePathname();
  const anterior = useRef<string | null>(null);

  useEffect(() => {
    const veioDoFinanceiro = anterior.current === null ? document.cookie.includes("nurture-financeiro-aberto=") : noFinanceiro(anterior.current);
    anterior.current = caminho;
    if (veioDoFinanceiro && !noFinanceiro(caminho)) void trancarFinanceiro();
  }, [caminho]);

  return null;
}
