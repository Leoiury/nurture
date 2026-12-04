import type { Metadata } from "next";
import { Borel, Geist_Mono, Outfit } from "next/font/google";
import { CHAVE_FOCO } from "@/lib/agenda/preferencias";
import "./globals.css";

// Identidade visual: Outfit no texto (geométrica e arredondada, como a da paleta da marca)
// e Borel, a manuscrita da marca, só em detalhes. A Dreaming Outloud Script do logo não
// tem licença para a web: ela aparece pelas imagens do logo.
const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin", "latin-ext"],
});

const borel = Borel({
  variable: "--font-borel",
  weight: "400",
  subsets: ["latin", "latin-ext"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Nurture",
  description: "Sistema gerencial da Nurture Terapias Integradas",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${outfit.variable} ${borel.variable} ${geistMono.variable} h-full antialiased`}
      // O script abaixo pode marcar data-foco antes da hidratação.
      suppressHydrationWarning
    >
      <head>
        {/* Aplica o modo foco da agenda antes da primeira pintura, sem o cabeçalho "piscar". */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{if(location.pathname.indexOf("/agenda")===0&&localStorage.getItem(${JSON.stringify(CHAVE_FOCO)})==="1")document.documentElement.setAttribute("data-foco","")}catch(e){}})()`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
