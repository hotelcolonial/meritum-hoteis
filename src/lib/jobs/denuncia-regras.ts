/**
 * Regras do Canal de Ética que não dependem do backend: prazos, protocolo e senha de acompanhamento.
 * A implementação do Supabase deve usar as mesmas funções (ou a mesma regra em SQL).
 */
import type { Data, Prazos, StatusDenuncia } from "./types";

/** Prazos iniciais; os valores em uso vêm das Configurações (Painel interno > Configurações > Canal de Ética) */
export const PRAZO_RETORNO_DIAS = 7;
export const PRAZO_CONCLUSAO_DIAS = 30;
export type PrazosCanal = { prazoRetornoDias: number; prazoConclusaoDias: number };
const PRAZOS_INICIAIS: PrazosCanal = { prazoRetornoDias: PRAZO_RETORNO_DIAS, prazoConclusaoDias: PRAZO_CONCLUSAO_DIAS };
export const DESCRICAO_MIN = 30;
export const DESCRICAO_MAX = 5000;

export const ENCERRADOS: StatusDenuncia[] = ["concluida", "arquivada"];

/** Data local de hoje, AAAA-MM-DD (só a data: nada de hora na denúncia) */
export function hoje(d = new Date()): Data {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Soma dias a uma data AAAA-MM-DD (negativo para voltar) */
export function somarDias(data: Data, dias: number): Data {
  const [a, m, d] = data.split("-").map(Number);
  return hoje(new Date(a, m - 1, d + dias));
}

export function calcularPrazos(
  d: { criadaEm: Data; primeiroRetornoEm: Data | null; encerradaEm: Data | null; status: StatusDenuncia },
  agora: Data = hoje(),
  { prazoRetornoDias, prazoConclusaoDias }: PrazosCanal = PRAZOS_INICIAIS,
): Prazos {
  const retornoAte = somarDias(d.criadaEm, prazoRetornoDias);
  const conclusaoAte = somarDias(d.criadaEm, prazoConclusaoDias);
  if (ENCERRADOS.includes(d.status)) return { retornoAte, conclusaoAte, atrasada: false, motivo: null };
  if (!d.primeiroRetornoEm && agora > retornoAte) return { retornoAte, conclusaoAte, atrasada: true, motivo: `Sem primeiro retorno há mais de ${prazoRetornoDias} ${prazoRetornoDias === 1 ? "dia" : "dias"}` };
  if (agora > conclusaoAte) return { retornoAte, conclusaoAte, atrasada: true, motivo: `Mais de ${prazoConclusaoDias} ${prazoConclusaoDias === 1 ? "dia" : "dias"} sem conclusão` };
  return { retornoAte, conclusaoAte, atrasada: false, motivo: null };
}

/** Sem caracteres ambíguos (0/O, 1/I/L) */
const ALFABETO_SENHA = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function aleatorios(n: number): number[] {
  const buf = new Uint32Array(n);
  // getRandomValues existe também fora de HTTPS (a demo abre pelo IP da rede)
  crypto.getRandomValues(buf);
  return Array.from(buf);
}

export function gerarSenhaAcompanhamento(tamanho = 8): string {
  return aleatorios(tamanho).map((n) => ALFABETO_SENHA[n % ALFABETO_SENHA.length]).join("");
}

/** MRT-AAAA-000000, sem repetir os já existentes */
export function gerarProtocolo(existentes: Set<string>, ano = new Date().getFullYear()): string {
  for (;;) {
    const p = `MRT-${ano}-${String(aleatorios(1)[0] % 1_000_000).padStart(6, "0")}`;
    if (!existentes.has(p)) return p;
  }
}

/** Protocolo e senha como a pessoa digita (espaços, minúsculas) */
export const normalizarProtocolo = (p: string) => p.trim().toUpperCase().replace(/\s+/g, "");
export const normalizarSenha = (s: string) => s.trim().toUpperCase().replace(/\s+/g, "");
