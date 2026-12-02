/**
 * Importação de colaboradores por planilha (CSV ou XLSX), feita no navegador do RH: nada do arquivo vai para o
 * servidor além das linhas confirmadas na revisão.
 *
 * - Colunas obrigatórias: nome, data de admissão e cargo. Opcionais: CPF, setor e líder. Os nomes das colunas são
 *   reconhecidos com variações ("Nome", "Data de ingresso", "Admissão", "Cargo/Função"...), e o cabeçalho pode estar
 *   em qualquer uma das primeiras linhas (planilhas com título em cima).
 * - A unidade é escolhida pelo RH para o arquivo inteiro.
 * - Setor: o da coluna "setor", se houver; senão, sugerido pelo cargo (tabela "Setor pelo cargo" das Configurações).
 *   Cargos sem correspondência vão para o setor padrão e aparecem destacados na revisão.
 * - Líder: o da coluna "líder", se houver e existir; senão, fica vazio (o RH completa depois, filtro "Sem líder").
 */
import { cpfValido, soDigitos } from "./cpf";
import type { ConfigCargos, RegraCargo } from "./configuracoes";
import type { ColaboradorInput, Data, ID, Lider, Setor } from "./types";

export const LINHAS_MAX = 2000;

/* ================================================================ Planilha → linhas de texto */

/** Linha da planilha: número como o Excel mostra (1 = primeira linha) e as células como texto */
export type LinhaPlanilha = { numero: number; celulas: string[] };

/** CSV simples com aspas ("a; b" e "" dentro de aspas). Separador: ";" (Excel em português) ou ",". */
export function lerCsv(texto: string): LinhaPlanilha[] {
  const t = texto.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const primeira = t.split("\n", 1)[0] ?? "";
  const sep = (primeira.match(/;/g)?.length ?? 0) >= (primeira.match(/,/g)?.length ?? 0) ? ";" : ",";
  const linhas: LinhaPlanilha[] = [];
  let linha: string[] = [];
  let campo = "";
  let aspas = false;
  let numero = 1;
  let inicio = 1;
  const fechar = () => { linha.push(campo); linhas.push({ numero: inicio, celulas: linha }); linha = []; campo = ""; };
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (aspas) {
      if (ch === '"' && t[i + 1] === '"') { campo += '"'; i++; }
      else if (ch === '"') aspas = false;
      else { if (ch === "\n") numero++; campo += ch; }
    } else if (ch === '"') aspas = true;
    else if (ch === sep) { linha.push(campo); campo = ""; }
    else if (ch === "\n") { fechar(); numero++; inicio = numero; }
    else campo += ch;
  }
  if (campo || linha.length) fechar();
  return linhas.filter((l) => l.celulas.some((c) => c.trim()));
}

/* ----- XLSX: um .zip com XML. Leitura mínima, sem biblioteca: primeira planilha, textos e números. ----- */

const u16 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u32 = (b: Uint8Array, i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;

async function inflar(dados: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate-raw");
  const saida = new Blob([dados as BlobPart]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(saida).arrayBuffer());
}

/** Arquivos do .zip pelo nome (só os pedidos são descompactados) */
async function lerZip(b: Uint8Array, quero: (nome: string) => boolean): Promise<Map<string, string>> {
  let fim = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 0xffff); i--) if (u32(b, i) === 0x06054b50) { fim = i; break; }
  if (fim < 0) throw new Error("zip");
  const total = u16(b, fim + 10);
  let p = u32(b, fim + 16);
  const arquivos = new Map<string, string>();
  const dec = new TextDecoder("utf-8");
  for (let n = 0; n < total; n++) {
    if (u32(b, p) !== 0x02014b50) throw new Error("zip");
    const metodo = u16(b, p + 10), tamanho = u32(b, p + 20);
    const lenNome = u16(b, p + 28), lenExtra = u16(b, p + 30), lenComent = u16(b, p + 32), local = u32(b, p + 42);
    const nome = dec.decode(b.subarray(p + 46, p + 46 + lenNome));
    p += 46 + lenNome + lenExtra + lenComent;
    if (!quero(nome)) continue;
    if (u32(b, local) !== 0x04034b50) throw new Error("zip");
    const ini = local + 30 + u16(b, local + 26) + u16(b, local + 28);
    const bruto = b.subarray(ini, ini + tamanho);
    if (metodo !== 0 && metodo !== 8) throw new Error("zip");
    arquivos.set(nome, dec.decode(metodo === 8 ? await inflar(bruto) : bruto));
  }
  return arquivos;
}

const ENTIDADES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
const textoXml = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTIDADES[e] ?? m,
  ).replace(/_x000[dD]_/g, "");
const textosT = (xml: string) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => textoXml(m[1])).join("");
const atributo = (attrs: string, nome: string) => attrs.match(new RegExp(`\\b${nome}="([^"]*)"`))?.[1];

/** "AB" → 27 (índice da coluna, a partir de 0) */
function indiceColuna(ref: string): number {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, "")) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export async function lerXlsx(arquivo: ArrayBuffer): Promise<LinhaPlanilha[]> {
  const b = new Uint8Array(arquivo);
  const xml = await lerZip(b, (n) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(n));
  // Primeira planilha do arquivo (a ordem das abas), não necessariamente sheet1.xml
  let caminho = "xl/worksheets/sheet1.xml";
  const rid = (xml.get("xl/workbook.xml") ?? "").match(/<sheet\b[^>]*\br:id="([^"]+)"/)?.[1];
  if (rid) {
    const alvo = [...(xml.get("xl/_rels/workbook.xml.rels") ?? "").matchAll(/<Relationship\b([^>]*)\/?>/g)]
      .map((m) => m[1]).find((a) => atributo(a, "Id") === rid);
    const t = alvo && atributo(alvo, "Target");
    if (t) caminho = t.startsWith("/") ? t.slice(1) : `xl/${t}`;
  }
  const folha = xml.get(caminho) ?? [...xml.entries()].find(([n]) => n.startsWith("xl/worksheets/"))?.[1];
  if (!folha) throw new Error("planilha");
  const compartilhados = [...(xml.get("xl/sharedStrings.xml") ?? "").matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => textosT(m[1]));

  const linhas: LinhaPlanilha[] = [];
  let seq = 0;
  for (const r of folha.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    seq = Number(atributo(r[1], "r")) || seq + 1;
    const celulas: string[] = [];
    let col = -1;
    for (const c of (r[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = atributo(c[1], "r");
      col = ref ? indiceColuna(ref) : col + 1;
      const tipo = atributo(c[1], "t");
      const corpo = c[2] ?? "";
      const v = corpo.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)?.[1];
      const valor = tipo === "s" ? compartilhados[Number(v)] ?? ""
        : tipo === "inlineStr" ? textosT(corpo)
        : v !== undefined ? textoXml(v) : "";
      celulas[col] = valor;
    }
    const densas = Array.from({ length: celulas.length }, (_, i) => celulas[i] ?? "");
    if (densas.some((x) => x.trim())) linhas.push({ numero: seq, celulas: densas });
  }
  return linhas;
}

/** CSV ou XLSX, pelo conteúdo (um XLSX começa com "PK", a assinatura do zip) */
export async function lerPlanilha(arquivo: File): Promise<LinhaPlanilha[]> {
  const buf = await arquivo.arrayBuffer();
  const ini = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  if (ini[0] === 0x50 && ini[1] === 0x4b) return lerXlsx(buf);
  if (/\.xls$/i.test(arquivo.name) || (ini[0] === 0xd0 && ini[1] === 0xcf)) throw new Error("xls");
  // CSV: UTF-8; se não for (Excel antigo salva em Windows-1252), lê como Windows-1252
  try {
    return lerCsv(new TextDecoder("utf-8", { fatal: true }).decode(buf));
  } catch {
    return lerCsv(new TextDecoder("windows-1252").decode(buf));
  }
}

/* ================================================================ Colunas */

export type CampoImportacao = "nome" | "admissao" | "cargo" | "cpf" | "setor" | "lider";
export const OBRIGATORIOS: CampoImportacao[] = ["nome", "admissao", "cargo"];
export const NOME_CAMPO: Record<CampoImportacao, string> = { nome: "nome", admissao: "data de admissão", cargo: "cargo", cpf: "CPF", setor: "setor", lider: "líder" };

/** Minúsculas, sem acentos, só letras e números separados por um espaço */
export const palavras = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Qual campo é esta coluna? A ordem dos testes importa ("Nome do líder" é líder; "Nome do cargo", cargo). */
export function campoDaColuna(titulo: string): CampoImportacao | null {
  const t = ` ${palavras(titulo)} `;
  const tem = (...ps: string[]) => ps.some((p) => t.includes(` ${p} `));
  if (tem("cpf")) return "cpf";
  if (tem("lider", "lideranca", "gestor", "gestora", "supervisor", "supervisora", "chefia", "superior")) return "lider";
  if (tem("setor", "departamento", "depto", "area")) return "setor";
  if (tem("admissao", "admitido", "admitida", "ingresso", "contratacao", "entrada")) return "admissao";
  if (tem("cargo", "funcao", "ocupacao")) return "cargo";
  if (tem("nome", "colaborador", "colaboradora", "funcionario", "funcionaria", "empregado", "empregada")) return "nome";
  return null;
}

export type Colunas = Partial<Record<CampoImportacao, number>>;

/** Procura o cabeçalho nas primeiras 15 linhas: a primeira que tem nome, admissão e cargo */
export function acharCabecalho(linhas: LinhaPlanilha[]): { indice: number; colunas: Colunas } | { faltando: CampoImportacao[] } {
  let melhor: CampoImportacao[] = OBRIGATORIOS;
  for (let i = 0; i < Math.min(15, linhas.length); i++) {
    const colunas: Colunas = {};
    linhas[i].celulas.forEach((titulo, j) => {
      const campo = campoDaColuna(titulo);
      if (campo && colunas[campo] === undefined) colunas[campo] = j;
    });
    const faltando = OBRIGATORIOS.filter((c) => colunas[c] === undefined);
    if (!faltando.length) return { indice: i, colunas };
    if (faltando.length < melhor.length) melhor = faltando;
  }
  return { faltando: melhor };
}

/* ================================================================ Valores */

const dataValida = (a: number, m: number, d: number): Data | null => {
  const dt = new Date(Date.UTC(a, m - 1, d));
  if (a < 1950 || a > 2100 || dt.getUTCFullYear() !== a || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
};

/**
 * Data de admissão como vem da planilha → AAAA-MM-DD, ou null se não der para entender.
 * dd/mm/aaaa (também com - ou .), dd/mm/aa (00–49 = 2000, 50–99 = 1900), AAAA-MM-DD (com ou sem hora) e o número
 * de série do Excel (datas do XLSX e CSVs exportados sem formatação).
 */
export function lerData(valor: string): Data | null {
  const v = valor.trim().replace(/\s+\d{1,2}:\d{2}(:\d{2})?$/, "");
  let m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (m) {
    let a = Number(m[3]);
    if (m[3].length === 2) a += a < 50 ? 2000 : 1900;
    return dataValida(a, Number(m[2]), Number(m[1]));
  }
  m = v.match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/);
  if (m) return dataValida(Number(m[1]), Number(m[2]), Number(m[3]));
  if (/^\d{4,5}(\.\d+)?$/.test(v)) {
    // Série do Excel: dias desde 30/12/1899
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(v)) * 864e5);
    return dataValida(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  return null;
}

/** CPF da planilha: só dígitos; número sem os zeros da esquerda (célula numérica do Excel) volta a ter 11 */
export function lerCpf(valor: string): string {
  const d = soDigitos(valor.replace(/\.0+$/, ""));
  return d.length >= 8 && d.length < 11 && /^\d+$/.test(valor.trim().replace(/\.0+$/, "")) ? d.padStart(11, "0") : d;
}

/* ================================================================ Setor pelo cargo */

/** Termo mais longo que aparece no cargo como palavras inteiras ("chefe de recepção" → recepção, nunca "chef") */
export function sugerirSetor(cargo: string, cargos: ConfigCargos): { setorId: ID; regra: RegraCargo | null } {
  const c = ` ${palavras(cargo)} `;
  let melhor: RegraCargo | null = null;
  let tamanho = 0;
  for (const r of cargos.regras) {
    const t = palavras(r.termo);
    if (t && t.length > tamanho && c.includes(` ${t} `)) { melhor = r; tamanho = t.length; }
  }
  return melhor ? { setorId: melhor.setorId, regra: melhor } : { setorId: cargos.setorPadraoId, regra: null };
}

/* ================================================================ Revisão */

export type LinhaRevisao = {
  /** Linha da planilha */
  numero: number;
  nome: string;
  /** Como estava na planilha (para mostrar quando não deu para ler) */
  admissaoTexto: string;
  admissao: Data | null;
  cargo: string;
  /** Só dígitos; null se a planilha não tem CPF nessa linha */
  cpf: string | null;
  setorId: ID;
  /** Setor sugerido pelo cargo sem correspondência na tabela (foi para o padrão): destacado na revisão */
  semCorrespondencia: boolean;
  /** O setor veio da coluna "setor" da planilha */
  setorDaPlanilha: boolean;
  liderId: ID | null;
  /** Impedem a importação da linha */
  erros: string[];
  /** Não impedem (por exemplo, líder da planilha que não existe: fica sem líder) */
  avisos: string[];
};

export type Revisao = { linhas: LinhaRevisao[]; erroGeral: null; colunas: Colunas } | { linhas: []; erroGeral: string };

/** Quem já está cadastrado (para não importar a mesma pessoa duas vezes) */
export type Existente = { nome: string; unidadeId: ID; cpf: string | null };

export function montarRevisao(
  linhas: LinhaPlanilha[],
  ctx: { unidadeId: ID; setores: Setor[]; lideres: Lider[]; cargos: ConfigCargos; existentes: Existente[] },
): Revisao {
  if (!linhas.length) return { linhas: [], erroGeral: "A planilha está vazia." };
  const cab = acharCabecalho(linhas);
  if ("faltando" in cab) {
    return { linhas: [], erroGeral: `Não encontrei a coluna de ${cab.faltando.map((c) => NOME_CAMPO[c]).join(", ")} nas primeiras linhas. A planilha precisa ter colunas de nome, data de admissão e cargo.` };
  }
  const dados = linhas.slice(cab.indice + 1);
  if (!dados.length) return { linhas: [], erroGeral: "A planilha só tem o cabeçalho." };
  if (dados.length > LINHAS_MAX) return { linhas: [], erroGeral: `A planilha tem ${dados.length} linhas; o limite é ${LINHAS_MAX} por importação.` };

  const { colunas } = cab;
  const nomeChave = (n: string) => palavras(n);
  const jaNaUnidade = new Set(ctx.existentes.filter((e) => e.unidadeId === ctx.unidadeId).map((e) => nomeChave(e.nome)));
  const cpfs = new Set(ctx.existentes.map((e) => e.cpf).filter(Boolean) as string[]);
  const nomesVistos = new Set<string>();
  const cpfsVistos = new Set<string>();
  const porNome = <T extends { nome: string }>(lista: T[], nome: string) => lista.find((x) => palavras(x.nome) === palavras(nome));

  const saida: LinhaRevisao[] = dados.map((l) => {
    const val = (c: CampoImportacao) => (colunas[c] !== undefined ? (l.celulas[colunas[c]!] ?? "").trim() : "");
    const erros: string[] = [];
    const avisos: string[] = [];
    const nome = val("nome").replace(/\s+/g, " ");
    const cargo = val("cargo").replace(/\s+/g, " ");
    const admissaoTexto = val("admissao");
    const admissao = admissaoTexto ? lerData(admissaoTexto) : null;
    if (!nome) erros.push("nome vazio");
    else if (nome.length > 200) erros.push("nome longo demais");
    if (!admissaoTexto) erros.push("data de admissão vazia");
    else if (!admissao) erros.push("data de admissão inválida");
    if (!cargo) erros.push("cargo vazio");
    else if (cargo.length > 200) erros.push("cargo longo demais");

    const cpfTexto = val("cpf");
    const cpf = cpfTexto ? lerCpf(cpfTexto) : null;
    if (cpf !== null) {
      if (!cpfValido(cpf)) erros.push("CPF inválido");
      else if (cpfs.has(cpf)) erros.push("CPF já cadastrado");
      else if (cpfsVistos.has(cpf)) erros.push("CPF repetido na planilha");
      else cpfsVistos.add(cpf);
    }
    if (nome) {
      const k = nomeChave(nome);
      if (jaNaUnidade.has(k)) erros.push("já cadastrado nesta unidade (mesmo nome)");
      else if (nomesVistos.has(k)) erros.push("repetido na planilha (mesmo nome)");
      nomesVistos.add(k);
    }

    // Setor: o da planilha, se existir; senão, pelo cargo
    const setorTexto = val("setor");
    const setorPlanilha = setorTexto ? porNome(ctx.setores, setorTexto) : undefined;
    if (setorTexto && !setorPlanilha) avisos.push(`setor "${setorTexto}" não existe: sugerido pelo cargo`);
    const sugestao = sugerirSetor(cargo, ctx.cargos);

    const liderTexto = val("lider");
    const lider = liderTexto ? porNome(ctx.lideres, liderTexto) : undefined;
    if (liderTexto && !lider) avisos.push(`líder "${liderTexto}" não encontrado: fica sem líder`);

    return {
      numero: l.numero, nome, admissaoTexto, admissao, cargo, cpf,
      setorId: setorPlanilha?.id ?? sugestao.setorId,
      semCorrespondencia: !setorPlanilha && !sugestao.regra,
      setorDaPlanilha: !!setorPlanilha,
      liderId: lider?.id ?? null,
      erros, avisos,
    };
  });
  return { linhas: saida, erroGeral: null, colunas };
}

/** Linha da revisão (sem erros) → o que vai para o repositório */
export const paraColaborador = (l: LinhaRevisao, unidadeId: ID): ColaboradorInput => ({
  nome: l.nome, cpf: l.cpf, unidadeId, setorId: l.setorId, cargo: l.cargo, liderId: l.liderId, ativo: true, dataAdmissao: l.admissao,
});

/** Planilha modelo (com ";" e BOM, para o Excel abrir com acentos certos) */
export function modeloCsv(): string {
  return "﻿" + [
    "Nome;Data de admissão;Cargo",
    "Maria Exemplo da Silva;15/03/2024;Recepcionista",
    "João Exemplo Souza;02/08/2023;Garçom",
  ].join("\r\n") + "\r\n";
}
