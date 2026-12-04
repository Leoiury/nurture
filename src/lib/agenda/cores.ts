// Paleta de cores dos planos (cor do card na agenda). A tela de criação/edição
// de planos oferece apenas estas opções, para manter a agenda legível. As cores
// por status, no calendário do profissional, usam a mesma paleta.
// As da marca vêm da paleta da Nurture (referencias/paleta.jpeg). Laranja e Azul
// claro eram quase iguais a tons da marca e passaram a eles (migration
// 20261204120000, que atualiza os planos e as cores já escolhidas).

import type { Status } from "./dados";

export type CorDaPaleta = { nome: string; hex: string };

export const CORES_GERAIS: readonly CorDaPaleta[] = [
  { nome: "Azul", hex: "#4A90D9" },
  { nome: "Azul claro", hex: "#B1D4E0" },
  { nome: "Verde escuro", hex: "#2E7D5B" },
  { nome: "Verde claro", hex: "#A8DDB5" },
  { nome: "Turquesa", hex: "#7FD1C7" },
  { nome: "Amarelo", hex: "#F6D365" },
  { nome: "Laranja", hex: "#F7A57A" },
  { nome: "Vermelho", hex: "#D9534F" },
  { nome: "Vermelho claro", hex: "#F2A19D" },
  { nome: "Rosa", hex: "#F2A7C3" },
  { nome: "Roxo", hex: "#B39DDB" },
  { nome: "Marrom", hex: "#B08968" },
  { nome: "Cinza", hex: "#D0D3D4" },
];

/** Da marca, sem equivalente parecido entre as gerais. */
export const CORES_DA_MARCA: readonly CorDaPaleta[] = [
  { nome: "Verde sálvia", hex: "#B7BAA5" },
  { nome: "Creme", hex: "#EDE4CD" },
  { nome: "Amarelo claro", hex: "#F9D599" },
  { nome: "Rosa claro", hex: "#F9C3C0" },
  { nome: "Lilás", hex: "#B2B4D1" },
  { nome: "Roxo escuro", hex: "#4F4489" },
  { nome: "Terracota", hex: "#C0582A" },
];

export const PALETA_PLANOS: readonly CorDaPaleta[] = [...CORES_GERAIS, ...CORES_DA_MARCA];

/** A paleta em grupos, para os seletores. */
export const GRUPOS_DA_PALETA = [
  { titulo: null, cores: CORES_GERAIS },
  { titulo: "Da marca Nurture", cores: CORES_DA_MARCA },
] as const;

/** Cores do calendário do profissional, antes de ele personalizar. */
export const CORES_STATUS_PADRAO: Record<Status, string> = {
  marcado: "#4A90D9",
  confirmado: "#7FD1C7",
  atendido: "#2E7D5B",
  faltou: "#D9534F",
  desmarcado: "#D0D3D4",
};

export const ROTULOS_DOS_STATUS: [Status, string][] = [
  ["marcado", "Marcado"],
  ["confirmado", "Confirmado"],
  ["atendido", "Atendido"],
  ["faltou", "Faltou"],
  ["desmarcado", "Desmarcado"],
];

/** As cores escolhidas pelo profissional, sobre o padrão; o que não for da paleta é ignorado. */
export function coresDoStatus(salvas: unknown): Record<Status, string> {
  const cores = { ...CORES_STATUS_PADRAO };
  if (!salvas || typeof salvas !== "object") return cores;
  const validas = new Set<string>(PALETA_PLANOS.map((c) => c.hex));
  for (const [status] of ROTULOS_DOS_STATUS) {
    const cor = (salvas as Record<string, unknown>)[status];
    if (typeof cor === "string" && validas.has(cor)) cores[status] = cor;
  }
  return cores;
}

export const TEXTO_ESCURO = "#1f2421";
export const TEXTO_CLARO = "#ffffff";

function luminancia(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Cor de texto (escura ou branca) com maior contraste sobre o fundo informado. */
export function corDoTexto(fundo: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(fundo)) return TEXTO_ESCURO;
  const l = luminancia(fundo);
  const contrasteEscuro = (l + 0.05) / (luminancia(TEXTO_ESCURO) + 0.05);
  const contrasteClaro = 1.05 / (l + 0.05);
  return contrasteEscuro >= contrasteClaro ? TEXTO_ESCURO : TEXTO_CLARO;
}
