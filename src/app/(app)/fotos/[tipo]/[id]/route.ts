import { NextResponse } from "next/server";
import { BUCKET_DE_FOTOS, ehTipoDePessoa } from "@/lib/fotos";
import { createClient } from "@/lib/supabase/server";

/**
 * Abre a foto de uma pessoa por um link temporário. O cadastro é lido com as permissões de
 * quem pede: sem acesso à pessoa, não há foto (o Storage confere de novo).
 */
export async function GET(_request: Request, { params }: RouteContext<"/fotos/[tipo]/[id]">) {
  const { tipo, id } = await params;
  const naoEncontrada = new NextResponse("Foto não encontrada.", { status: 404 });
  if (!ehTipoDePessoa(tipo) || !/^[0-9a-f-]{36}$/i.test(id)) return naoEncontrada;

  const supabase = await createClient();
  const { data: pessoa } = await supabase.from(tipo).select("foto").eq("id", id).maybeSingle();
  if (!pessoa?.foto) return naoEncontrada;
  const { data, error } = await supabase.storage.from(BUCKET_DE_FOTOS).createSignedUrl(pessoa.foto, 600);
  if (error || !data) return naoEncontrada;

  const resposta = NextResponse.redirect(data.signedUrl);
  // Só neste navegador, por pouco tempo (o endereço muda quando a foto muda).
  resposta.headers.set("Cache-Control", "private, max-age=300");
  resposta.headers.set("Referrer-Policy", "no-referrer");
  return resposta;
}
