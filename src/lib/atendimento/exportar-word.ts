// Registro de um atendimento em Word (.docx). Biblioteca pesada: só é carregada ao exportar.

import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HorizontalPositionRelativeFrom,
  ImageRun,
  LevelFormat,
  PageNumber,
  Paragraph,
  ShadingType,
  TextRun,
  UnderlineType,
  VerticalPositionRelativeFrom,
  convertMillimetersToTwip,
} from "docx";
import { temConteudo, type Documento } from "./conteudo";
import { COR_DO_TITULO, MARGENS_DO_TIMBRADO_MM, TIMBRADO, TITULO_DO_DOCUMENTO, marcasDoTrecho, type DadosDoDocumento, type Secao, type Timbrado } from "./exportar";

const NUMERACAO = "lista-numerada";
const NIVEIS = 4;

/** No Word, as cores vão sem o "#". */
const hex = (cor: string) => cor.replace("#", "");

function trechoEmWord(no: Documento): TextRun {
  if (no.type === "hardBreak") return new TextRun({ break: 1 });
  const m = marcasDoTrecho(no);
  return new TextRun({
    text: no.text ?? "",
    bold: m.negrito,
    italics: m.italico,
    ...(m.sublinhado ? { underline: { type: UnderlineType.SINGLE, ...(m.corDoSublinhado ? { color: hex(m.corDoSublinhado) } : {}) } } : {}),
    ...(m.cor ? { color: hex(m.cor) } : {}),
    ...(m.fundo ? { shading: { type: ShadingType.CLEAR, color: "auto", fill: hex(m.fundo) } } : {}),
  });
}

const ALTURA_A4_MM = 297;
/** A4 em pixels de 96 dpi, a medida das imagens no Word. */
const LARGURA_A4_PX = 794;
const EMU_POR_MM = 36000;

/** Uma faixa do timbrado, atrás do texto, presa à página (da borda esquerda à direita). */
function faixaDoTimbrado(data: Uint8Array, alturaMm: number, topoMm: number): ImageRun {
  return new ImageRun({
    type: "png",
    data,
    transformation: { width: LARGURA_A4_PX, height: Math.round((LARGURA_A4_PX * alturaMm) / 210) },
    floating: {
      horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: 0 },
      verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: Math.round(topoMm * EMU_POR_MM) },
      behindDocument: true,
      allowOverlap: true,
    },
  });
}

type Lista = { tipo: "marcadores" } | { tipo: "numerada"; instancia: number };

function blocoEmWord(no: Documento, novaInstancia: () => number, lista?: Lista, nivel = 0): Paragraph[] {
  const emLista = lista && (lista.tipo === "marcadores" ? { bullet: { level: nivel } } : { numbering: { reference: NUMERACAO, level: nivel, instance: lista.instancia } });
  switch (no.type) {
    case "paragraph":
      return [new Paragraph({ children: (no.content ?? []).map(trechoEmWord), spacing: { after: 80 }, ...emLista })];
    case "horizontalRule":
      return [new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "9CA3AF", space: 1 } }, spacing: { after: 120 } })];
    case "bulletList":
    case "orderedList": {
      // Cada lista numerada recomeça do 1. Dentro de um item, ela desce um nível.
      const nova: Lista = no.type === "bulletList" ? { tipo: "marcadores" } : { tipo: "numerada", instancia: novaInstancia() };
      const nivelDaLista = lista ? nivel + 1 : 0;
      return (no.content ?? []).flatMap((item) => (item.content ?? []).flatMap((filho) => blocoEmWord(filho, novaInstancia, nova, nivelDaLista)));
    }
    default:
      return (no.content ?? []).flatMap((filho) => blocoEmWord(filho, novaInstancia, lista, nivel));
  }
}

export function paraWord(d: DadosDoDocumento, secoes: Secao[], timbrado?: Timbrado<Uint8Array>): Document {
  let instancias = 0;
  const novaInstancia = () => ++instancias;
  const linhaDeDado = (rotulo: string, valor: string, depois = 0) =>
    new Paragraph({ children: [new TextRun({ text: `${rotulo}: `, bold: true }), new TextRun(valor)], spacing: { after: depois } });

  return new Document({
    title: `${TITULO_DO_DOCUMENTO} - ${d.paciente}`,
    numbering: {
      config: [
        {
          reference: NUMERACAO,
          levels: Array.from({ length: NIVEIS }, (_, nivel) => ({
            level: nivel,
            format: LevelFormat.DECIMAL,
            text: `%${nivel + 1}.`,
            alignment: AlignmentType.LEFT,
            style: { paragraph: { indent: { left: 720 * (nivel + 1), hanging: 360 } } },
          })),
        },
      ],
    },
    sections: [
      {
        ...(timbrado && {
          properties: {
            page: {
              margin: {
                top: convertMillimetersToTwip(MARGENS_DO_TIMBRADO_MM.topo),
                bottom: convertMillimetersToTwip(MARGENS_DO_TIMBRADO_MM.base),
                left: convertMillimetersToTwip(MARGENS_DO_TIMBRADO_MM.lados),
                right: convertMillimetersToTwip(MARGENS_DO_TIMBRADO_MM.lados),
                header: convertMillimetersToTwip(5),
                // O número da página fica logo acima dos contatos do rodapé.
                footer: convertMillimetersToTwip(TIMBRADO.rodape.alturaMm + 1),
              },
            },
          },
          headers: { default: new Header({ children: [new Paragraph({ children: [faixaDoTimbrado(timbrado.cabecalho, TIMBRADO.cabecalho.alturaMm, 0)] })] }) },
        }),
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({ children: [PageNumber.CURRENT, " de ", PageNumber.TOTAL_PAGES], size: 18, color: "6B7280" }),
                  ...(timbrado ? [faixaDoTimbrado(timbrado.rodape, TIMBRADO.rodape.alturaMm, ALTURA_A4_MM - TIMBRADO.rodape.alturaMm)] : []),
                ],
              }),
            ],
          }),
        },
        children: [
          new Paragraph({ children: [new TextRun({ text: TITULO_DO_DOCUMENTO, bold: true, size: 36, color: COR_DO_TITULO.replace("#", "") })], spacing: { after: 160 } }),
          linhaDeDado("Paciente", d.paciente),
          linhaDeDado("Data", d.quando),
          linhaDeDado("Profissional", d.profissional, 200),
          ...secoes.flatMap((s) => [
            ...(s.titulo ? [new Paragraph({ children: [new TextRun({ text: s.titulo, bold: true, size: 26, color: COR_DO_TITULO.replace("#", "") })], spacing: { before: 200, after: 80 }, keepNext: true })] : []),
            ...(temConteudo(s.texto) ? blocoEmWord(s.texto!, novaInstancia) : [new Paragraph({ children: [new TextRun({ text: "Sem texto.", color: "6B7280" })] })]),
          ]),
        ],
      },
    ],
  });
}
