import { redirect } from "next/navigation";
import { ehAdm } from "@/lib/auth/usuario";

export default async function Configuracoes() {
  // Planos (com os valores) são só do ADM: a recepção começa nos tipos.
  redirect((await ehAdm()) ? "/configuracoes/planos" : "/configuracoes/tipos");
}
