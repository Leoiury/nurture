import type { Metadata } from "next";
import Link from "next/link";
import { credenciaisDoLoginAutomatico } from "@/lib/auth/login-automatico";
import { LogoVertical, TelaDaMarca } from "../marca";
import { FormLogin } from "./form-login";

export const metadata: Metadata = { title: "Entrar · Nurture" };

export default function LoginPage() {
  return (
    <TelaDaMarca>
        <h1>
          <LogoVertical className="mx-auto h-auto w-56" />
        </h1>
        <p className="mt-4 text-center text-sm text-muted">Entre para acessar a agenda.</p>
        <FormLogin />
        {/* Só no ambiente de testes local (depois de "Sair", o login automático fica desligado). */}
        {credenciaisDoLoginAutomatico() && (
          <Link href="/login?automatico" className="mt-4 block text-center text-sm text-accent hover:underline">
            Entrar com o usuário de teste
          </Link>
        )}
    </TelaDaMarca>
  );
}
