"use client";

// Celular: no lugar do cabeçalho, um botão no canto inferior direito (abaixo do "+" da
// agenda) abre o menu em tela inteira: a marca no topo e grades de blocos (ícone e nome):
// as páginas, as opções da agenda (que ela coloca no espaço ID_DO_MENU_DA_PAGINA) e as
// configurações. No computador, nada disso aparece.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { sair } from "@/lib/auth/actions";
import { BlocoDoMenu, GradeDoMenu, ICONES } from "./blocos-do-menu";
import { ABAS } from "./configuracoes/abas";
import { itensDoMenu, type Perfil } from "./nav-principal";

const ICONE_DA_PAGINA: Record<string, ReactNode> = {
  "/agenda": ICONES.agenda,
  "/pacientes": ICONES.pacientes,
  "/profissionais": ICONES.profissionais,
  "/notificacoes": ICONES.notificacoes,
  "/financeiro": ICONES.financeiro,
  "/conta": ICONES.conta,
};

const ICONE_DA_CONFIGURACAO: Record<string, ReactNode> = {
  "/configuracoes/planos": ICONES.planos,
  "/configuracoes/tipos": ICONES.tipos,
  "/configuracoes/feriados": ICONES.feriados,
  "/configuracoes/datas": ICONES.datas,
  "/configuracoes/importar": ICONES.importar,
  "/configuracoes/usuarios": ICONES.usuarios,
};

/** Nomes curtos para caber no bloco. */
const ROTULO_CURTO: Record<string, string> = {
  "/configuracoes/tipos": "Tipos",
  "/configuracoes/feriados": "Feriados",
  "/configuracoes/datas": "Datas",
  "/configuracoes/importar": "Importar",
};

/** Onde a página atual (a agenda) põe as opções dela dentro do menu. */
export const ID_DO_MENU_DA_PAGINA = "menu-do-celular-pagina";
/** Avisa a página que o menu fechou (para fechar os painéis dela). */
export const EVENTO_MENU_FECHADO = "menu-do-celular:fechado";

type Props = {
  perfil: Perfil;
  pendentes: number;
  nome: string;
  desenvolvedor: boolean;
  /** Configurações (ADM e recepção). */
  configuracoes: string | null;
  logo: ReactNode;
};

export function MenuDoCelular({ perfil, pendentes, nome, desenvolvedor, configuracoes, logo }: Props) {
  const [aberto, setAberto] = useState(false);
  const caminho = usePathname();
  const [caminhoAberto, setCaminhoAberto] = useState(caminho);
  // Ao navegar, o menu fecha.
  if (aberto && caminho !== caminhoAberto) {
    setAberto(false);
    setCaminhoAberto(caminho);
  }

  useEffect(() => {
    if (!aberto) {
      window.dispatchEvent(new Event(EVENTO_MENU_FECHADO));
      return;
    }
    const aoTeclar = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [aberto]);

  // Qualquer link do menu (inclusive os da agenda, que só mudam a semana) fecha o menu.
  function aoClicar(e: MouseEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("a[href]")) setAberto(false);
  }

  const itens = itensDoMenu(perfil);
  const contaNoMenu = itens.some((i) => i.href === "/conta");
  const secundario = "rounded-full bg-black/[0.04] px-3.5 py-2 text-sm text-muted hover:bg-black/[0.07] hover:text-foreground";

  return (
    <div className="sm:hidden">
      {/* Sempre montado (escondido quando fechado): a agenda põe as opções dela aqui. */}
      <div
        id="menu-do-celular"
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        hidden={!aberto}
        inert={!aberto}
        onClick={aoClicar}
        className={`fixed inset-0 z-[60] flex-col gap-6 ${aberto ? "flex" : "hidden"} overflow-y-auto overscroll-contain bg-surface px-5 pt-5 pb-24`}
      >
        <div className="faixa-da-marca relative -mx-5 -mt-5 flex items-center justify-between gap-3 px-5 pt-4 pb-3">
          {logo}
          <span className="truncate text-sm text-muted">{nome}</span>
        </div>

        <GradeDoMenu titulo="Páginas">
          {itens.map((i) => (
            <BlocoDoMenu
              key={i.href}
              href={i.href}
              icone={ICONE_DA_PAGINA[i.href]}
              rotulo={i.rotulo}
              ativo={caminho === i.href || caminho.startsWith(`${i.href}/`)}
              selo={i.href === "/notificacoes" && pendentes > 0 ? pendentes : undefined}
            />
          ))}
          {!contaNoMenu && <BlocoDoMenu href="/conta" icone={ICONES.conta} rotulo="Minha conta" ativo={caminho.startsWith("/conta")} />}
        </GradeDoMenu>

        {/* Opções da página atual (a agenda), em blocos também. */}
        <div id={ID_DO_MENU_DA_PAGINA} className="empty:hidden" />

        {configuracoes && (
          <GradeDoMenu titulo="Configurações">
            {ABAS.filter((a) => perfil === "adm" || !("soAdm" in a)).map((a) => (
              <BlocoDoMenu key={a.href} href={a.href} icone={ICONE_DA_CONFIGURACAO[a.href]} rotulo={ROTULO_CURTO[a.href] ?? a.rotulo} ativo={caminho.startsWith(a.href)} />
            ))}
          </GradeDoMenu>
        )}

        <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border pt-4">
          {desenvolvedor && (
            <Link href="/ver-como" className={secundario}>
              Ver como
            </Link>
          )}
          <form action={sair} className="ml-auto">
            <button type="submit" className={secundario}>
              Sair
            </button>
          </form>
        </div>
      </div>

      <button
        type="button"
        onClick={() => {
          setCaminhoAberto(caminho);
          setAberto(!aberto);
        }}
        aria-expanded={aberto}
        aria-controls="menu-do-celular"
        aria-label={aberto ? "Fechar o menu" : "Menu"}
        // Fechado, fica sob os painéis e diálogos (z-50); aberto, sobre o próprio menu. right-6:
        // menor que o "+" (size-14, right-5), fica centrado na mesma vertical que ele.
        className={`fixed right-6 bottom-5 inline-flex size-12 items-center justify-center rounded-full bg-surface text-foreground shadow-lg ring-1 ring-black/10 transition active:scale-95 ${aberto ? "z-[70]" : "z-30"}`}
      >
        {aberto ? (
          <svg width="18" height="18" viewBox="0 0 16 16" fill="none" aria-hidden>
            <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        ) : (
          // Janela de quatro partes.
          <svg width="20" height="20" viewBox="0 0 16 16" fill="none" aria-hidden>
            <rect x="2" y="2" width="5" height="5" rx="1.3" stroke="currentColor" strokeWidth="1.4" />
            <rect x="9" y="2" width="5" height="5" rx="1.3" stroke="currentColor" strokeWidth="1.4" />
            <rect x="2" y="9" width="5" height="5" rx="1.3" stroke="currentColor" strokeWidth="1.4" />
            <rect x="9" y="9" width="5" height="5" rx="1.3" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        )}
        {!aberto && pendentes > 0 && (
          <span aria-label={`${pendentes} notificações`} className="absolute -top-1 -right-1 min-w-5 rounded-full bg-amber-400 px-1 text-center text-[11px] leading-5 font-semibold text-amber-950 tabular-nums">
            {pendentes}
          </span>
        )}
      </button>
    </div>
  );
}
