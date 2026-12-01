/**
 * Rascunho do formulário de denúncia, só para não perder o que foi escrito quando a pessoa sai para entrar
 * com CPF e senha (manifestação identificada). Fica no sessionStorage desta aba (some ao fechar) e é
 * apagado no envio. Não é dado do backend: vale igual para o demo e para o Supabase.
 */
const CHAVE = "mn_jobs_rascunho_denuncia";

export function salvarRascunho<T>(valor: T) {
  try {
    sessionStorage.setItem(CHAVE, JSON.stringify(valor));
  } catch {}
}

/** Lê e apaga (o rascunho só serve para uma volta) */
export function retomarRascunho<T>(): T | null {
  try {
    const s = sessionStorage.getItem(CHAVE);
    sessionStorage.removeItem(CHAVE);
    return s ? (JSON.parse(s) as T) : null;
  } catch {
    return null;
  }
}

export function apagarRascunho() {
  try {
    sessionStorage.removeItem(CHAVE);
  } catch {}
}
