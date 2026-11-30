// Junta as migrations ainda não aplicadas em produção num roteiro único para o SQL
// Editor do Supabase (quando o `db push` não dá: a senha do banco não passa por aqui).
//
// O roteiro roda numa transação só: confere que a produção está na migration esperada,
// aplica todas em ordem, registra cada uma em supabase_migrations.schema_migrations
// (para um `db push` futuro não repetir) e confere o resultado. Qualquer erro desfaz tudo.
//
// Uso:  node scripts/roteiro-sql-editor.mjs <última versão já em produção> [saída.sql]
//   ex.: node scripts/roteiro-sql-editor.mjs 20261117120000 roteiro.sql

import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const [ultimaEmProducao, saida] = process.argv.slice(2);
if (!/^\d{14}$/.test(ultimaEmProducao ?? "")) {
  console.error("Informe a última versão já aplicada em produção (14 dígitos).");
  process.exit(1);
}

const PASTA = "supabase/migrations";
const novas = readdirSync(PASTA)
  .filter((f) => /^\d{14}_.+\.sql$/.test(f))
  .sort()
  .filter((f) => f.slice(0, 14) > ultimaEmProducao)
  .map((f) => ({ versao: f.slice(0, 14), nome: f.slice(15, -4), sql: readFileSync(`${PASTA}/${f}`, "utf8") }));
if (novas.length === 0) {
  console.error("Nenhuma migration depois dessa versão.");
  process.exit(1);
}
for (const m of novas) {
  if (/^\s*(begin|commit|rollback)\s*;/im.test(m.sql)) throw new Error(`${m.versao}: a migration tem begin/commit próprio.`);
  if (/\bconcurrently\b/i.test(m.sql)) throw new Error(`${m.versao}: "concurrently" não roda dentro de transação.`);
}

const lista = novas.map((m) => `'${m.versao}'`).join(", ");
const partes = [
  `-- Roteiro para o SQL Editor do projeto nurture. Gerado por scripts/roteiro-sql-editor.mjs.`,
  `-- Migrations: ${novas.map((m) => `${m.versao}_${m.nome}`).join(", ")}.`,
  `-- Roda tudo ou nada: se aparecer um erro, nada foi aplicado.`,
  ``,
  `begin;`,
  ``,
  `-- Conferência: a produção está exatamente em ${ultimaEmProducao}, sem nenhuma das novas.`,
  `do $$`,
  `begin`,
  `  if (select max(version) from supabase_migrations.schema_migrations) <> '${ultimaEmProducao}' then`,
  `    raise exception 'A última migration em produção não é ${ultimaEmProducao}: confira antes de seguir.';`,
  `  end if;`,
  `  if exists (select 1 from supabase_migrations.schema_migrations where version in (${lista})) then`,
  `    raise exception 'Alguma destas migrations já foi aplicada.';`,
  `  end if;`,
  `end;`,
  `$$;`,
];
for (const m of novas) {
  partes.push(
    ``,
    `-- ═══ ${m.versao}_${m.nome} ═══`,
    ``,
    m.sql.trimEnd(),
    ``,
    `insert into supabase_migrations.schema_migrations (version, name, statements) values ('${m.versao}', '${m.nome}', '{}');`,
  );
}
partes.push(
  ``,
  `-- Conferência final: todas registradas.`,
  `do $$`,
  `begin`,
  `  if (select count(*) from supabase_migrations.schema_migrations where version in (${lista})) <> ${novas.length} then`,
  `    raise exception 'Nem todas as migrations ficaram registradas.';`,
  `  end if;`,
  `end;`,
  `$$;`,
  ``,
  `commit;`,
  ``,
  `select version, name from supabase_migrations.schema_migrations order by version desc limit ${novas.length + 1};`,
  ``,
);

const roteiro = partes.join("\n");
if (saida) {
  writeFileSync(saida, roteiro);
  console.log(`Roteiro com ${novas.length} migrations gravado em ${saida}.`);
} else process.stdout.write(roteiro);
