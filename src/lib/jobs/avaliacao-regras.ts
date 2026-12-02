/**
 * Regras das avaliações que não dependem do backend (o Supabase deve aplicar as mesmas, de preferência numa
 * função no banco que devolve só o agregado):
 * - cada resposta vira uma nota de 0 a 100; perguntas negativas têm a escala invertida;
 * - a nota da dimensão é a média das notas das respostas dela;
 * - níveis de risco: Baixo (70 ou mais), Moderado (50 a 69), Alto (menos de 50);
 * - ANONIMATO: recorte com menos de 5 respondentes não mostra número nenhum (nem a contagem).
 */
import { DIMENSOES, perguntasDe, type Dimensao } from "./questionario";

export const MIN_RESPOSTAS = 5;
export const AVISO_OCULTO = "Resultado oculto para proteger o anonimato (menos de 5 respostas).";

export type Risco = "baixo" | "moderado" | "alto";
export const NOME_RISCO: Record<Risco, string> = { baixo: "Baixo", moderado: "Moderado", alto: "Alto" };

/** Valor de 1 a 5 → nota de 0 a 100 (invertida nas perguntas negativas) */
export function pontuar(valor: number, negativa = false): number {
  const v = Math.min(5, Math.max(1, valor));
  return ((negativa ? 5 - v : v - 1) / 4) * 100;
}

export function nivelRisco(nota: number): Risco {
  if (nota >= 70) return "baixo";
  if (nota >= 50) return "moderado";
  return "alto";
}

/** Uma resposta para o cálculo (sem nada de quem respondeu) */
export type RespostaCalculo = { perguntaId: string; valor: number };

/**
 * Respondentes de um recorte: todas as perguntas (ativas no ciclo) são obrigatórias, então cada respondente tem
 * exatamente uma resposta em cada pergunta do ciclo, e o número de respondentes é o maior número de respostas de
 * uma pergunta (as respostas não guardam quem respondeu). Igual ao avaliacao_agregado do banco, e independe de
 * qual pergunta foi desativada.
 */
export function contarRespondentes(respostas: RespostaCalculo[]): number {
  const n = new Map<string, number>();
  for (const r of respostas) n.set(r.perguntaId, (n.get(r.perguntaId) ?? 0) + 1);
  return Math.max(0, ...n.values());
}

/** Soma das notas por dimensão → nota arredondada, na ordem do questionário */
function notasDasSomas(itens: [string, number][], dimensoes: Dimensao[]): NotaDimensao[] {
  const porId = new Map(perguntasDe(dimensoes).map((p) => [p.id, p]));
  const soma = new Map<string, { total: number; n: number }>();
  for (const [perguntaId, valor] of itens) {
    const p = porId.get(perguntaId);
    if (!p || typeof valor !== "number") continue;
    const s = soma.get(p.dimensaoId) ?? { total: 0, n: 0 };
    s.total += pontuar(valor, p.negativa);
    s.n += 1;
    soma.set(p.dimensaoId, s);
  }
  return dimensoes.filter((d) => soma.has(d.id)).map((d) => {
    const s = soma.get(d.id)!;
    const nota = Math.round(s.total / s.n);
    return { id: d.id, nome: d.nome, nota, risco: nivelRisco(nota) };
  });
}

export type NotaDimensao = { id: string; nome: string; nota: number; risco: Risco };

/**
 * Nota de cada dimensão (arredondada), na ordem do questionário; dimensões sem resposta ficam de fora.
 * dimensoes: o questionário DA VERSÃO DO CICLO (perguntas negativas e nomes daquela versão).
 */
export function notasPorDimensao(respostas: RespostaCalculo[], dimensoes: Dimensao[] = DIMENSOES): NotaDimensao[] {
  return notasDasSomas(respostas.map((r) => [r.perguntaId, r.valor]), dimensoes);
}

export type Recorte = { oculto: true } | { oculto: false; respondentes: number; dimensoes: NotaDimensao[] };

/** Resultado de um recorte com a regra do anonimato aplicada: abaixo de 5 respondentes, nenhum número sai daqui */
export function resultadoDoRecorte(respostas: RespostaCalculo[], dimensoes: Dimensao[] = DIMENSOES): Recorte {
  const respondentes = contarRespondentes(respostas);
  if (respondentes < MIN_RESPOSTAS) return { oculto: true };
  return { oculto: false, respondentes, dimensoes: notasPorDimensao(respostas, dimensoes) };
}

/**
 * Mesmo cálculo de notasPorDimensao, a partir das MÉDIAS por pergunta (o que o banco devolve no modo Supabase:
 * nunca as respostas individuais). Como todas as perguntas são obrigatórias, cada pergunta tem o mesmo número de
 * respostas e a média das notas é a nota da média (pontuar é linear).
 */
export function notasDeMedias(medias: Record<string, number>, dimensoes: Dimensao[] = DIMENSOES): NotaDimensao[] {
  return notasDasSomas(Object.entries(medias), dimensoes);
}
