/**
 * Regras das avaliações que não dependem do backend (o Supabase deve aplicar as mesmas, de preferência numa
 * função no banco que devolve só o agregado):
 * - cada resposta vira uma nota de 0 a 100; perguntas negativas têm a escala invertida;
 * - a nota da dimensão é a média das notas das respostas dela;
 * - níveis de risco: Baixo (70 ou mais), Moderado (50 a 69), Alto (menos de 50);
 * - ANONIMATO: recorte com menos de 5 respondentes não mostra número nenhum (nem a contagem).
 */
import { DIMENSOES, PERGUNTA_POR_ID, PERGUNTAS } from "./questionario";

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
 * Respondentes de um recorte: todas as perguntas são obrigatórias, então cada respondente tem exatamente uma
 * resposta na primeira pergunta do questionário (as respostas não guardam quem respondeu).
 */
const PRIMEIRA = PERGUNTAS[0].id;
export const contarRespondentes = (respostas: RespostaCalculo[]) => respostas.filter((r) => r.perguntaId === PRIMEIRA).length;

export type NotaDimensao = { id: string; nome: string; nota: number; risco: Risco };

/** Nota de cada dimensão (arredondada), na ordem do questionário; dimensões sem resposta ficam de fora */
export function notasPorDimensao(respostas: RespostaCalculo[]): NotaDimensao[] {
  const soma = new Map<string, { total: number; n: number }>();
  for (const r of respostas) {
    const p = PERGUNTA_POR_ID.get(r.perguntaId);
    if (!p) continue;
    const s = soma.get(p.dimensaoId) ?? { total: 0, n: 0 };
    s.total += pontuar(r.valor, p.negativa);
    s.n += 1;
    soma.set(p.dimensaoId, s);
  }
  return DIMENSOES.filter((d) => soma.has(d.id)).map((d) => {
    const s = soma.get(d.id)!;
    const nota = Math.round(s.total / s.n);
    return { id: d.id, nome: d.nome, nota, risco: nivelRisco(nota) };
  });
}

export type Recorte = { oculto: true } | { oculto: false; respondentes: number; dimensoes: NotaDimensao[] };

/** Resultado de um recorte com a regra do anonimato aplicada: abaixo de 5 respondentes, nenhum número sai daqui */
export function resultadoDoRecorte(respostas: RespostaCalculo[]): Recorte {
  const respondentes = contarRespondentes(respostas);
  if (respondentes < MIN_RESPOSTAS) return { oculto: true };
  return { oculto: false, respondentes, dimensoes: notasPorDimensao(respostas) };
}

/**
 * Mesmo cálculo de notasPorDimensao, a partir das MÉDIAS por pergunta (o que o banco devolve no modo Supabase:
 * nunca as respostas individuais). Como todas as perguntas são obrigatórias, cada pergunta tem o mesmo número de
 * respostas e a média das notas é a nota da média (pontuar é linear).
 */
export function notasDeMedias(medias: Record<string, number>): NotaDimensao[] {
  const soma = new Map<string, { total: number; n: number }>();
  for (const [perguntaId, media] of Object.entries(medias)) {
    const p = PERGUNTA_POR_ID.get(perguntaId);
    if (!p || typeof media !== "number") continue;
    const s = soma.get(p.dimensaoId) ?? { total: 0, n: 0 };
    s.total += pontuar(media, p.negativa);
    s.n += 1;
    soma.set(p.dimensaoId, s);
  }
  return DIMENSOES.filter((d) => soma.has(d.id)).map((d) => {
    const s = soma.get(d.id)!;
    const nota = Math.round(s.total / s.n);
    return { id: d.id, nome: d.nome, nota, risco: nivelRisco(nota) };
  });
}
