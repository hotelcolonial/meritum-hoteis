/**
 * PDF mínimo (sem biblioteca): páginas A4 com texto em Helvetica e Courier, linhas e tracejados. Usado para a lista
 * de códigos de ativação que o RH imprime e recorta. Texto em Windows-1252 (WinAnsiEncoding): acentos do português
 * funcionam; caracteres fora dele viram "?".
 */

export const A4 = { largura: 595.28, altura: 841.89 } as const;
type Fonte = "F1" | "F2" | "F3"; // Helvetica, Helvetica-Bold, Courier-Bold

/** Windows-1252 para os caracteres de 0x80–0x9F que importam aqui; o resto do Latin-1 é igual */
const CP1252: Record<string, number> = { "€": 0x80, "‚": 0x82, "„": 0x84, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97 };

function bytesWinAnsi(s: string): string {
  let r = "";
  for (const ch of s.normalize("NFC")) {
    const c = ch.codePointAt(0)!;
    const b = CP1252[ch] ?? (c < 0x80 || (c >= 0xa0 && c <= 0xff) ? c : 0x3f);
    r += String.fromCharCode(b);
  }
  return r;
}

/** Texto literal do PDF: escapa \, ( e ) */
const literal = (s: string) => `(${bytesWinAnsi(s).replace(/[\\()]/g, (m) => `\\${m}`)})`;

/** Largura aproximada da Helvetica (média por caractere), para cortar textos longos */
export function cortar(texto: string, tamanho: number, larguraMax: number): string {
  const largura = (t: string) => t.length * tamanho * 0.52;
  if (largura(texto) <= larguraMax) return texto;
  let t = texto;
  while (t.length > 1 && largura(t + "...") > larguraMax) t = t.slice(0, -1);
  return t.trimEnd() + "...";
}

export class PaginaPdf {
  partes: string[] = [];
  texto(x: number, y: number, t: string, tamanho = 10, fonte: Fonte = "F1", cinza = 0) {
    this.partes.push(`${cinza} g BT /${fonte} ${tamanho} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td ${literal(t)} Tj ET`);
  }
  linha(x1: number, y1: number, x2: number, y2: number, espessura = 0.5, tracejada = false, cinza = 0.6) {
    this.partes.push(`${cinza} G ${espessura} w ${tracejada ? "[3 3] 0 d" : "[] 0 d"} ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
  }
  retangulo(x: number, y: number, l: number, a: number, cinza = 0.94) {
    this.partes.push(`${cinza} g ${x.toFixed(2)} ${y.toFixed(2)} ${l.toFixed(2)} ${a.toFixed(2)} re f`);
  }
}

/** Monta o arquivo: catálogo, páginas, 3 fontes e um fluxo de conteúdo por página */
export function montarPdf(paginas: PaginaPdf[], titulo: string): Uint8Array {
  const objetos: string[] = [];
  const n = paginas.length;
  // 1 catálogo, 2 páginas, 3-5 fontes, 6 info; depois, por página: página e conteúdo
  const idPagina = (i: number) => 7 + i * 2;
  objetos[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objetos[2] = `<< /Type /Pages /Kids [${paginas.map((_, i) => `${idPagina(i)} 0 R`).join(" ")}] /Count ${n} >>`;
  objetos[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objetos[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
  objetos[5] = "<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>";
  objetos[6] = `<< /Title ${literal(titulo)} /Producer (Meritum Carreiras) >>`;
  paginas.forEach((p, i) => {
    const conteudo = p.partes.join("\n");
    objetos[idPagina(i)] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4.largura} ${A4.altura}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${idPagina(i) + 1} 0 R >>`;
    objetos[idPagina(i) + 1] = `<< /Length ${conteudo.length} >>\nstream\n${conteudo}\nendstream`;
  });
  let pdf = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
  const offsets: number[] = [];
  for (let i = 1; i < objetos.length; i++) {
    offsets[i] = pdf.length;
    pdf += `${i} 0 obj\n${objetos[i]}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${objetos.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objetos.length; i++) pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objetos.length} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  // Cada caractere da string já é um byte (texto convertido para Windows-1252 acima)
  return Uint8Array.from(pdf, (c) => c.charCodeAt(0));
}
