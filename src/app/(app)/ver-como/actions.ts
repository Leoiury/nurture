"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

type Resultado = { ok: true } | { ok: false; erro: string };

/** Perfil Desenvolvedor: passa a ver o sistema como outro usuário (null sai do modo). */
export async function definirVerComo(usuarioId: string | null): Promise<Resultado> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("definir_ver_como", { p_usuario: usuarioId as string });
  if (error) return { ok: false, erro: error.code === "P0001" ? error.message : "Não foi possível trocar a visão." };
  revalidatePath("/", "layout");
  return { ok: true };
}
