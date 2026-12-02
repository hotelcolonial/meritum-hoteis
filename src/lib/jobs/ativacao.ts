/**
 * Código de ativação do primeiro acesso (substitui a conferência por CPF + data de admissão). Vale para o modo demo
 * e para o servidor.
 *
 * - 6 caracteres de um alfabeto sem caracteres ambíguos (sem 0/O, 1/I/L): 31^6 ≈ 887 milhões de combinações.
 * - Válido por 30 dias. Guardado só como hash; o RH vê a lista uma vez, logo depois de gerar.
 * - Gerar outro código para a mesma pessoa invalida o anterior. Depois de usado, não serve de novo.
 * - Primeiro acesso: código → a pessoa confirma o nome → CPF (validado e único) → Aviso de Privacidade → senha.
 * - Limite de tentativas (o código não identifica ninguém antes de conferido): no Supabase, 5 erros por endereço de
 *   rede bloqueiam esse endereço por 15 minutos e 30 erros em 1 hora, no total, bloqueiam todos por 15 minutos.
 */
import { A4, cortar, montarPdf, PaginaPdf } from "./pdf";
import type { Data, ID } from "./types";

export const ALFABETO_CODIGO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODIGO_TAMANHO = 6;
export const CODIGO_VALIDADE_DIAS = 30;

/** O que o RH recebe uma vez (lista impressa ou CSV) */
export type CodigoAtivacao = { colaboradorId: ID; nome: string; setor: string; codigo: string; expiraEm: Data };

export type ConferirCodigoResultado = { ok: true; nome: string } | { ok: false; motivo: "invalido" | "bloqueado" };

export const ERRO_CODIGO = "Código inválido ou vencido. Confira as letras e os números ou peça um novo código ao RH.";
export const ERRO_BLOQUEADO = "Muitas tentativas com código errado. Aguarde 15 minutos e tente de novo.";

/** Sorteia um código. aleatorio(n) devolve um inteiro de 0 a n - 1 (no servidor, crypto.randomInt). */
export function gerarCodigo(aleatorio: (n: number) => number): string {
  return Array.from({ length: CODIGO_TAMANHO }, () => ALFABETO_CODIGO[aleatorio(ALFABETO_CODIGO.length)]).join("");
}

/** Sorteio com crypto.getRandomValues (navegador), sem viés */
export function aleatorioNavegador(n: number): number {
  const limite = Math.floor(0x1_0000_0000 / n) * n;
  const b = new Uint32Array(1);
  do crypto.getRandomValues(b);
  while (b[0] >= limite);
  return b[0] % n;
}

/**
 * Como a pessoa digitou → o código, ou null se não pode ser um código. Aceita minúsculas, espaços e hífen
 * ("k7m-2qx"). Caracteres ambíguos fora do alfabeto (0, O, 1, I, L) nunca aparecem nos códigos.
 */
export function normalizarCodigo(digitado: string): string | null {
  const c = digitado.toUpperCase().replace(/[\s.-]/g, "");
  if (c.length !== CODIGO_TAMANHO) return null;
  for (const ch of c) if (!ALFABETO_CODIGO.includes(ch)) return null;
  return c;
}

/** Para mostrar e imprimir: "K7M 2QX" (o espaço é só visual) */
export const formatarCodigo = (c: string) => `${c.slice(0, 3)} ${c.slice(3)}`;

/** Lista de códigos em CSV (Excel em português: ";" e BOM para os acentos) */
export function codigosCsv(itens: CodigoAtivacao[]): string {
  // Começo com = + - @ viraria fórmula no Excel: vai com apóstrofo
  const campo = (bruto: string) => {
    const v = /^[=+\-@]/.test(bruto) ? `'${bruto}` : bruto;
    return /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  return "﻿" + ["nome;setor;codigo", ...itens.map((i) => [i.nome, i.setor, i.codigo].map(campo).join(";"))].join("\r\n") + "\r\n";
}

/* ---------- Lista impressa (PDF): um recorte por pessoa ---------- */

const dataBr = (d: Data) => d.split("-").reverse().join("/");

/**
 * PDF para imprimir e recortar: cabeçalho com a unidade, a data e a validade; um recorte por pessoa com nome, setor,
 * código e a instrução do primeiro acesso. endereco: onde fica o primeiro acesso (ex.: meritumhoteis.com.br/jobs/colaborador).
 */
export function codigosPdf(itens: CodigoAtivacao[], ctx: { unidade: string; geradoEm: Data; endereco: string }): Uint8Array {
  const M = 40, L = A4.largura - 2 * M, ALTURA = 64;
  const paginas: PaginaPdf[] = [];
  let p = new PaginaPdf();
  let y = A4.altura - M;
  p.texto(M, y - 14, "Códigos de ativação do primeiro acesso", 16, "F2");
  const validade = itens.length ? dataBr(itens.reduce((a, i) => (i.expiraEm < a ? i.expiraEm : a), itens[0].expiraEm)) : "";
  p.texto(M, y - 32, cortar(`${ctx.unidade} · gerados em ${dataBr(ctx.geradoEm)} · válidos até ${validade} · ${itens.length} ${itens.length === 1 ? "código" : "códigos"}`, 10, L), 10, "F1", 0.25);
  p.texto(M, y - 48, cortar("Entregue cada recorte pessoalmente. Cada código vale uma vez; depois, a pessoa entra com CPF e senha.", 9, L), 9, "F1", 0.25);
  p.texto(M, y - 61, cortar("Confidencial: depois de entregar os códigos, guarde esta folha em local seguro ou destrua.", 9, L), 9, "F2", 0.25);
  y -= 76;
  for (const item of itens) {
    if (y - ALTURA < M + 16) {
      paginas.push(p);
      p = new PaginaPdf();
      y = A4.altura - M;
    }
    p.linha(M, y, M + L, y, 0.6, true);
    p.texto(M + 4, y - 20, cortar(item.nome, 12, L - 150), 12, "F2");
    p.texto(M + 4, y - 34, cortar(item.setor, 9, L - 150), 9, "F1", 0.35);
    p.texto(M + 4, y - 52, cortar(`Acesse ${ctx.endereco}, clique em "Primeiro acesso" e digite o código. Válido até ${dataBr(item.expiraEm)}.`, 8, L - 150), 8, "F1", 0.35);
    p.retangulo(M + L - 132, y - 46, 128, 32);
    p.texto(M + L - 124, y - 36, formatarCodigo(item.codigo), 20, "F3");
    y -= ALTURA;
  }
  p.linha(M, y, M + L, y, 0.6, true);
  paginas.push(p);
  paginas.forEach((pg, i) => pg.texto(M, M - 16, `Página ${i + 1} de ${paginas.length}`, 8, "F1", 0.5));
  return montarPdf(paginas, "Códigos de ativação");
}
