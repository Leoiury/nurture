import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "./database.types";

const URL_DO_SUPABASE = process.env.NEXT_PUBLIC_SUPABASE_URL!;

/**
 * Desenvolvimento local aberto de outro aparelho na rede (ex.: celular no Wi-Fi, em
 * http://192.168.x.x:3000): o Supabase local está em 127.0.0.1, que no celular é o próprio
 * celular. Troca pelo endereço do computador e mantém o nome do cookie da sessão (derivado
 * da URL original), para o navegador e o servidor enxergarem a mesma sessão.
 * Na produção a URL é a do supabase.co e nada muda.
 */
function enderecoNaRede(): { url: string; cookie?: string } {
  if (typeof window === "undefined") return { url: URL_DO_SUPABASE };
  const original = new URL(URL_DO_SUPABASE);
  const local = original.hostname === "127.0.0.1" || original.hostname === "localhost";
  const aqui = window.location.hostname;
  if (!local || aqui === "localhost" || aqui === "127.0.0.1") return { url: URL_DO_SUPABASE };
  const naRede = new URL(URL_DO_SUPABASE);
  naRede.hostname = aqui;
  return { url: naRede.origin, cookie: `sb-${original.hostname.split(".")[0]}-auth-token` };
}

export function createClient() {
  const { url, cookie } = enderecoNaRede();
  return createBrowserClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, cookie ? { cookieOptions: { name: cookie } } : undefined);
}
