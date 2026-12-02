import "server-only";
import { createHash, createHmac, randomBytes, randomInt } from "node:crypto";
export { randomInt };
import { argon2id, argon2Verify } from "hash-wasm";

/* ---------- Senhas: argon2id (parâmetros mínimos da OWASP: 19 MiB, 2 iterações, 1 linha) ---------- */

/** Os mesmos parâmetros ficam em scripts/criar-admin.mjs */
export const ARGON2 = { memorySize: 19456, iterations: 2, parallelism: 1, hashLength: 32 } as const;

export function hashSenha(senha: string): Promise<string> {
  return argon2id({ ...ARGON2, password: senha, salt: randomBytes(16), outputType: "encoded" });
}

export async function confereSenha(senha: string, hash: string | null | undefined): Promise<boolean> {
  if (!hash) {
    // Mesmo custo quando o usuário não existe (não revela pela demora se o CPF ou e-mail existe)
    await hashSenha(senha);
    return false;
  }
  try {
    return await argon2Verify({ password: senha, hash });
  } catch {
    return false;
  }
}

/** Sem caracteres ambíguos (0/O, 1/I/L) */
const ALFABETO = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
export function senhaTemporaria(tamanho = 12): string {
  return Array.from({ length: tamanho }, () => ALFABETO[randomInt(ALFABETO.length)]).join("");
}

export const SENHA_MIN = 8;
export const SENHA_MAX = 200;

/* ---------- Sessão: token aleatório no cookie; no banco, só o SHA-256 ---------- */

export const SESSAO_HORAS = 8;
export const COOKIE_COLABORADOR = "mn_jobs_colaborador";
export const COOKIE_INTERNO = "mn_jobs_interno";
/** O cookie só vai para as rotas da API do sistema */
const COOKIE_PATH = "/api/jobs";

export const novoToken = () => randomBytes(32).toString("base64url");
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function cookieSessao(nome: string, token: string): string {
  return `${nome}=${token}; Path=${COOKIE_PATH}; Max-Age=${SESSAO_HORAS * 3600}; HttpOnly; Secure; SameSite=Strict`;
}

export function cookieApagar(nome: string): string {
  return `${nome}=; Path=${COOKIE_PATH}; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;
}

export function lerCookies(cabecalho: string | null): Map<string, string> {
  const m = new Map<string, string>();
  for (const parte of (cabecalho ?? "").split(";")) {
    const i = parte.indexOf("=");
    if (i > 0) m.set(parte.slice(0, i).trim(), parte.slice(i + 1).trim());
  }
  return m;
}

/* ---------- Limite de tentativas: chave = HMAC (nunca o CPF, e-mail ou protocolo em si) ---------- */

export function chaveTentativa(tipo: "cpf" | "email" | "protocolo" | "ativacao", valor: string): string {
  const segredo = process.env.SUPABASE_SECRET_KEY ?? "";
  return createHmac("sha256", segredo).update(`${tipo}:${valor}`).digest("hex");
}

/**
 * Código de ativação → hash guardado no banco (HMAC-SHA-256 com a chave do servidor: sem ela, nem quem tem uma cópia
 * do banco consegue testar códigos). Trocar SUPABASE_SECRET_KEY invalida os códigos ainda não usados (o RH gera outros).
 */
export function hashCodigoAtivacao(codigo: string): string {
  const segredo = process.env.SUPABASE_SECRET_KEY ?? "";
  return createHmac("sha256", segredo).update(`codigo-ativacao:${codigo}`).digest("hex");
}

/**
 * Endereço de rede do pedido, só para o limite de tentativas do código de ativação (vira HMAC; nunca é gravado nem
 * registrado). Atrás de proxy: o ÚLTIMO item de X-Forwarded-For, que é o que o proxy acrescentou (os anteriores
 * podem ter vindo do próprio navegador). Sem cabeçalho: "" (todos dividem o mesmo limite, além do limite total).
 */
export function enderecoDoPedido(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  const ultimo = xff?.split(",").map((s) => s.trim()).filter(Boolean).pop();
  return (ultimo ?? req.headers.get("x-real-ip") ?? "").slice(0, 100);
}

/* ---------- Origem: só pedidos do próprio site ---------- */

/**
 * Confere Origin (e Sec-Fetch-Site, quando existe) contra o endereço do site: o host do pedido (atrás de proxy,
 * X-Forwarded-Host) ou NEXT_PUBLIC_SITE_URL. Sem Origin: recusa.
 */
export function origemValida(req: Request): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const origem = req.headers.get("origin");
  if (!origem) return false;
  let host: string;
  try {
    host = new URL(origem).host;
  } catch {
    return false;
  }
  const aceitos = new Set<string>();
  for (const h of [req.headers.get("x-forwarded-host"), req.headers.get("host")]) if (h) aceitos.add(h.split(",")[0].trim());
  try {
    if (process.env.NEXT_PUBLIC_SITE_URL) aceitos.add(new URL(process.env.NEXT_PUBLIC_SITE_URL).host);
  } catch {}
  return aceitos.has(host);
}

/* ---------- Datas: o sistema guarda só a data, no fuso de Brasília ---------- */

export function hojeBrasil(d = new Date()): string {
  // en-CA formata como AAAA-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** timestamptz do banco → "AAAA-MM-DDTHH:MM:00" no horário de Brasília (formato que as telas usam) */
export function momentoBrasil(iso: string): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(iso))
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00`;
}
