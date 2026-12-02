import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Cliente do Supabase com a chave SECRETA (papel service_role). Só no servidor: o import "server-only" quebra o
 * build se algum componente do navegador importar este arquivo. As variáveis não têm NEXT_PUBLIC_, então nunca
 * entram no código do navegador.
 */
let cliente: SupabaseClient | null = null;

export function db(): SupabaseClient {
  if (cliente) return cliente;
  const url = process.env.SUPABASE_URL;
  const chave = process.env.SUPABASE_SECRET_KEY;
  if (!url || !chave) throw new ErroBanco("config", "Supabase não configurado (SUPABASE_URL e SUPABASE_SECRET_KEY).");
  cliente = createClient(url, chave, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  });
  return cliente;
}

/** Erro do banco sem expor detalhes (nem dados) para o navegador nem para os logs */
export class ErroBanco extends Error {
  constructor(public codigo: string, mensagem: string) {
    super(mensagem);
  }
}

/** Resultado de uma consulta: devolve os dados ou lança ErroBanco */
export function ok<T>(r: { data: T; error: { code?: string; message: string } | null }): T {
  if (r.error) throw new ErroBanco(r.error.code ?? "", r.error.message);
  return r.data;
}
