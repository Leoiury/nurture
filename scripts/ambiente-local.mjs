// Liga o app ao Supabase LOCAL (Docker) em vez do de produção.
//
// Uso:  npm run db:local         (sobe o Supabase local e roda este script)
//
// 1. Lê URL e chaves do `supabase status`.
// 2. Grava .env.development.local — o `npm run dev` passa a usar o banco local
//    (esse arquivo tem prioridade sobre o .env.local, que continua apontando para
//    a produção e é usado só pelos scripts de importação e de usuários).
// 3. Cria o usuário de teste (tests/e2e/usuario-teste.json), se não existir.
// 4. Liga o login automático com esse usuário (só no .env.development.local;
//    ver src/lib/auth/login-automatico.ts).
//
// Com --ci também grava .env.production.local, para `next build`/`next start`.

import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

// Comando fixo, sem argumentos vindos de fora (o shell é necessário para o npx no Windows).
const status = JSON.parse(execSync("npx supabase status -o json", { encoding: "utf8" }));

// Os nomes das chaves variam entre versões do CLI (publishable/anon, secret/service_role).
const url = status.API_URL;
const publica = status.PUBLISHABLE_KEY ?? status.ANON_KEY;
const secreta = status.SECRET_KEY ?? status.SERVICE_ROLE_KEY;
if (!url || !publica || !secreta) {
  throw new Error(`Supabase local sem URL/chaves. Ele está rodando? (npx supabase start)\n${JSON.stringify(status, null, 2)}`);
}
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(url)) throw new Error(`URL não é local: ${url}`);

const { email, senha } = JSON.parse(readFileSync("tests/e2e/usuario-teste.json", "utf8"));

const conteudo = `# Gerado por scripts/ambiente-local.mjs — Supabase LOCAL (dados fictícios).
# Apague este arquivo para o \`npm run dev\` voltar a usar a produção (.env.local).
NEXT_PUBLIC_SUPABASE_URL=${url}
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${publica}
SUPABASE_SECRET_KEY=${secreta}
`;
// O login automático só vai para o arquivo do `npm run dev` (nunca para o build).
writeFileSync(
  ".env.development.local",
  `${conteudo}# Login automático do ambiente de testes (apague as duas linhas para desligar).
LOGIN_AUTOMATICO_EMAIL=${email}
LOGIN_AUTOMATICO_SENHA=${senha}
`,
);
if (process.argv.includes("--ci")) writeFileSync(".env.production.local", conteudo);
console.log(`Ambiente local configurado: ${url}`);

const db = createClient(url, secreta, { auth: { persistSession: false } });
const { error } = await db.auth.admin.createUser({
  email,
  password: senha,
  email_confirm: true,
  app_metadata: { perfil: "dev" },
});
if (error && !/already|registered|exists/i.test(error.message)) throw error;
console.log(`Usuário de teste: ${email} / ${senha}`);

// Logins fixos para ver o app com cada perfil (dados fictícios, só no banco local).
// Recriados a cada `npm run db:local:reset`; quem já existe fica como está.
const PERFIS_LOCAIS = [
  { email: "ana@nurture.local", senha: "ana-local-123", nome: "Ana Beatriz Costa", perfil: "profissional", profissional: "Ana Beatriz Costa" },
  { email: "recepcao@nurture.local", senha: "recepcao-local-123", nome: "Recepção", perfil: "limitado" },
  { email: "direcao@nurture.local", senha: "direcao-local-123", nome: "Direção", perfil: "adm", profissional: "Daniel Rocha" },
  { email: "dev@nurture.local", senha: "dev-local-123", nome: "Desenvolvedor", perfil: "adm", desenvolvedor: true },
];
for (const p of PERFIS_LOCAIS) {
  const { data, error: erro } = await db.auth.admin.createUser({
    email: p.email,
    password: p.senha,
    email_confirm: true,
    app_metadata: { perfil: p.perfil },
    user_metadata: { nome: p.nome },
  });
  if (erro) {
    if (!/already|registered|exists/i.test(erro.message)) throw erro;
    continue;
  }
  const profissional = p.profissional && (await db.from("profissionais").select("id").eq("nome", p.profissional).maybeSingle()).data;
  const { error: erroUsuario } = await db
    .from("usuarios")
    .update({ perfil: p.perfil, nome: p.nome, profissional_id: profissional?.id ?? null, ...(p.desenvolvedor ? { desenvolvedor: true } : {}) })
    .eq("id", data.user.id);
  if (erroUsuario) throw erroUsuario;
  console.log(`Login local: ${p.email} / ${p.senha} (${p.nome})`);
}

// PIN do financeiro dos logins ADM locais (os testes digitam este; ver tests/e2e/ajudantes.ts).
const PIN_LOCAL = "135790";
for (const { email: e, senha: s } of [{ email, senha }, ...PERFIS_LOCAIS.filter((p) => p.perfil === "adm")]) {
  const login = createClient(url, publica, { auth: { persistSession: false } });
  const { error: erroLogin } = await login.auth.signInWithPassword({ email: e, password: s });
  if (erroLogin) continue;
  const { error: erroPin } = await login.rpc("criar_pin_financeiro", { p_pin: PIN_LOCAL });
  if (!erroPin) console.log(`PIN do financeiro de ${e}: ${PIN_LOCAL}`);
  else if (!/já foi criado|direção/.test(erroPin.message)) throw erroPin;
}
