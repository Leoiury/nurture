import Image from "next/image";
import iconeEngrenagem from "../../public/marca/icone-engrenagem.png";
import iconeFlor from "../../public/marca/icone-flor.png";
import iconeFone from "../../public/marca/icone-fone.png";
import iconeTablet from "../../public/marca/icone-tablet.png";
import logoHorizontal from "../../public/marca/logo-horizontal.png";
import logoVertical from "../../public/marca/logo-vertical.png";
import personagens from "../../public/marca/personagens.png";

// Identidade visual da Nurture: logo (imagens em public/marca, tiradas de referencias/)
// e o fundo com o padrão de ícones da marca, nas telas de entrada.

/** Logo com os personagens e "Nurture · Terapias Integradas" ao lado (cabeçalho). */
export function LogoHorizontal({ className }: { className?: string }) {
  return <Image src={logoHorizontal} alt="Nurture" priority className={className} />;
}

/** Logo com os personagens em cima (telas de entrada). */
export function LogoVertical({ className }: { className?: string }) {
  return <Image src={logoVertical} alt="Nurture" priority className={className} />;
}

/** Telas de entrada (login, cadastro): o padrão de ícones da marca ao fundo e um cartão no centro. */
export function TelaDaMarca({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative flex flex-1 items-center justify-center overflow-hidden px-4 py-12">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.22]"
        style={{ backgroundImage: "url(/marca/padrao-icones.png)", backgroundSize: "360px" }}
      />
      <div className="relative w-full max-w-sm rounded-3xl bg-surface p-8 shadow-lg ring-1 ring-black/5">{children}</div>
    </main>
  );
}

const ILUSTRACOES = {
  personagens: { imagem: personagens, altura: "h-16" },
  flor: { imagem: iconeFlor, altura: "h-14" },
  fone: { imagem: iconeFone, altura: "h-12" },
  tablet: { imagem: iconeTablet, altura: "h-11" },
  engrenagem: { imagem: iconeEngrenagem, altura: "h-12" },
} as const;

/** Lista ou painel sem nada para mostrar: um ícone da marca e a mensagem. */
export function EstadoVazio({ ilustracao, children }: { ilustracao: keyof typeof ILUSTRACOES; children: React.ReactNode }) {
  const { imagem, altura } = ILUSTRACOES[ilustracao];
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl bg-surface p-6 text-center text-sm text-muted ring-1 ring-black/5">
      <Image src={imagem} alt="" aria-hidden className={`${altura} w-auto`} />
      <p>{children}</p>
    </div>
  );
}
