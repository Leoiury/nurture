// Fotos das pessoas (pacientes, responsáveis, profissionais e usuários): bucket privado,
// caminho "<tipo>/<id>/<arquivo>.jpg". A imagem é reduzida no navegador antes de subir.

export const BUCKET_DE_FOTOS = "fotos";

export const TIPOS_DE_PESSOA = ["pacientes", "responsaveis", "profissionais", "usuarios"] as const;
export type TipoDePessoa = (typeof TIPOS_DE_PESSOA)[number];

export const ehTipoDePessoa = (t: string): t is TipoDePessoa => (TIPOS_DE_PESSOA as readonly string[]).includes(t);

/** Endereço da foto no sistema; a versão (o arquivo) muda a cada troca, para o navegador não usar a antiga. */
export function enderecoDaFoto(tipo: TipoDePessoa, id: string, caminho: string): string {
  return `/fotos/${tipo}/${id}?v=${encodeURIComponent(caminho.split("/").at(-1) ?? "")}`;
}

/** Iniciais para quando não há foto: primeiro e último nome. */
export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "?";
  const primeira = partes[0][0];
  const ultima = partes.length > 1 ? partes.at(-1)![0] : "";
  return (primeira + ultima).toUpperCase();
}
