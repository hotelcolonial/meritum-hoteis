#!/usr/bin/env node
/**
 * Aplica as migrations de supabase/migrations no banco de SUPABASE_DB_URL (.env.local, só na máquina local).
 * Faz o mesmo que `supabase db push --db-url`: cada arquivo pendente roda numa transação e fica registrado em
 * supabase_migrations.schema_migrations (a mesma tabela do Supabase CLI, que continua compatível).
 *
 *   npm run jobs:migrations            só lista o que está pendente (não muda nada)
 *   npm run jobs:migrations -- --aplicar
 *
 * Nunca imprime a URL, a senha nem chaves.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import nextEnv from "@next/env";
import pg from "pg";

const raiz = path.resolve(import.meta.dirname, "..");
nextEnv.loadEnvConfig(raiz, false, { info() {}, error: console.error });

const aplicar = process.argv.includes("--aplicar");
const url = process.env.SUPABASE_DB_URL;
if (!url) {
  console.error("Defina SUPABASE_DB_URL no .env.local.");
  process.exit(1);
}

const pasta = path.join(raiz, "supabase", "migrations");
const arquivos = readdirSync(pasta).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();

const esconder = (s) => String(s).replace(/postgres(ql)?:\/\/\S+/g, "[url]");
const cliente = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });

try {
  await cliente.connect();
  if (aplicar) {
    await cliente.query(`
      create schema if not exists supabase_migrations;
      create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);
    `);
  }
  const existe = (await cliente.query("select to_regclass('supabase_migrations.schema_migrations') is not null as ok")).rows[0].ok;
  const feitas = new Set(existe ? (await cliente.query("select version from supabase_migrations.schema_migrations")).rows.map((r) => r.version) : []);
  const pendentes = arquivos.filter((f) => !feitas.has(f.split("_")[0]));
  if (!pendentes.length) {
    console.log("Nenhuma migration pendente.");
  } else {
    console.log(`${aplicar ? "Aplicando" : "Pendentes"}:`);
    for (const f of pendentes) {
      const [version, ...resto] = f.replace(/\.sql$/, "").split("_");
      const sql = readFileSync(path.join(pasta, f), "utf8");
      if (!aplicar) { console.log(`  ${f}`); continue; }
      await cliente.query("begin");
      try {
        await cliente.query(sql);
        await cliente.query("insert into supabase_migrations.schema_migrations (version, statements, name) values ($1, $2, $3)", [version, [sql], resto.join("_")]);
        await cliente.query("commit");
        console.log(`  ok  ${f}`);
      } catch (e) {
        await cliente.query("rollback");
        throw new Error(`${f}: ${e.message}`);
      }
    }
    if (!aplicar) console.log("\nNada foi alterado. Para aplicar: npm run jobs:migrations -- --aplicar");
  }
} catch (e) {
  console.error("Erro:", esconder(e.message));
  process.exitCode = 1;
} finally {
  await cliente.end().catch(() => {});
}
