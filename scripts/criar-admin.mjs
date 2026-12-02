#!/usr/bin/env node
/**
 * Cria um usuário interno (RH ou Diretoria) no Supabase:  npm run jobs:criar-admin
 * Pergunta nome, e-mail e papel; gera uma senha TEMPORÁRIA (mostrada uma única vez) com troca obrigatória no
 * primeiro acesso. Usa SUPABASE_URL e SUPABASE_SECRET_KEY do .env.local (nunca imprime a URL nem a chave).
 */
import { randomBytes, randomInt } from "node:crypto";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import nextEnv from "@next/env";
import { createClient } from "@supabase/supabase-js";
import { argon2id } from "hash-wasm";

nextEnv.loadEnvConfig(path.resolve(import.meta.dirname, ".."), false, { info() {}, error: console.error });

const url = process.env.SUPABASE_URL;
const chave = process.env.SUPABASE_SECRET_KEY;
if (!url || !chave) {
  console.error("Defina SUPABASE_URL e SUPABASE_SECRET_KEY no .env.local.");
  process.exit(1);
}

// Mesmos parâmetros de src/lib/jobs/server/seguranca.ts (ARGON2)
const ARGON2 = { memorySize: 19456, iterations: 2, parallelism: 1, hashLength: 32 };
const ALFABETO = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
const senhaTemporaria = () => Array.from({ length: 12 }, () => ALFABETO[randomInt(ALFABETO.length)]).join("");

const rl = createInterface({ input: process.stdin, output: process.stdout });
const perguntar = async (texto, valida) => {
  for (;;) {
    const r = (await rl.question(texto)).trim();
    const erro = valida(r);
    if (!erro) return r;
    console.log(`  ${erro}`);
  }
};

try {
  console.log("Novo usuário interno do sistema de Carreiras (RH ou Diretoria)\n");
  const nome = await perguntar("Nome completo: ", (v) => (v.length >= 3 ? null : "Informe o nome."));
  const email = (await perguntar("E-mail: ", (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? null : "E-mail inválido."))).toLowerCase();
  const papel = (await perguntar("Papel (rh ou diretoria): ", (v) => (["rh", "diretoria"].includes(v.toLowerCase()) ? null : "Digite rh ou diretoria."))).toLowerCase();
  rl.close();

  const senha = senhaTemporaria();
  const senha_hash = await argon2id({ ...ARGON2, password: senha, salt: randomBytes(16), outputType: "encoded" });
  const db = createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await db.from("usuarios_internos").insert({ nome, email, papel, senha_hash, troca_senha: true, ativo: true });
  if (error) {
    console.error(error.code === "23505" ? "\nJá existe um usuário com este e-mail." : `\nNão foi possível criar o usuário (${error.code ?? "erro"}).`);
    process.exit(1);
  }
  console.log(`\nUsuário criado: ${nome} <${email}> (${papel === "rh" ? "RH" : "Diretoria"}).`);
  console.log(`Senha temporária: ${senha}`);
  console.log("Ela aparece só agora. No primeiro acesso (/jobs/admin), o sistema pede uma nova senha.");
} catch (e) {
  rl.close();
  console.error("Erro:", String(e?.message ?? e).replace(/https?:\/\/\S+/g, "[url]"));
  process.exit(1);
}
