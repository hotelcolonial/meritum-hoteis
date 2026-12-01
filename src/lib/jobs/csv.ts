/**
 * Importação de colaboradores por planilha CSV (Excel em português salva com ";"; também aceita ",").
 * Colunas: nome, cpf, unidade, setor, cargo, lider e, opcional, admissao (dd/mm/aaaa, usada no primeiro acesso).
 * Unidade, setor e líder são lidos pelo nome (sem diferenciar maiúsculas e acentos).
 */
import { cpfValido, soDigitos } from "./cpf";
import type { ColaboradorInput, Lider, Setor, Unidade } from "./types";

export const COLUNAS = ["nome", "cpf", "unidade", "setor", "cargo", "lider", "admissao"] as const;
const OBRIGATORIAS = ["nome", "cpf", "unidade", "setor", "cargo"] as const;

const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** CSV simples com aspas ("a; b" e "" dentro de aspas) */
export function lerCsv(texto: string): string[][] {
  const t = texto.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const primeira = t.split("\n", 1)[0] ?? "";
  const sep = (primeira.match(/;/g)?.length ?? 0) >= (primeira.match(/,/g)?.length ?? 0) ? ";" : ",";
  const linhas: string[][] = [];
  let linha: string[] = [];
  let campo = "";
  let aspas = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (aspas) {
      if (ch === '"' && t[i + 1] === '"') { campo += '"'; i++; }
      else if (ch === '"') aspas = false;
      else campo += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === sep) { linha.push(campo); campo = ""; }
    else if (ch === "\n") { linha.push(campo); linhas.push(linha); linha = []; campo = ""; }
    else campo += ch;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas.filter((l) => l.some((c) => c.trim()));
}

export type LinhaPrevia = {
  /** Número da linha na planilha (a 1 é o cabeçalho) */
  numero: number;
  nome: string;
  cpf: string;
  dados: ColaboradorInput | null;
  erros: string[];
};

export type Previa = { linhas: LinhaPrevia[]; erroGeral: string | null };

function data(valor: string): string | null | undefined {
  const v = valor.trim();
  if (!v) return null;
  const br = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const iso = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const [a, m, d] = br ? [br[3], br[2], br[1]] : iso ? [iso[1], iso[2], iso[3]] : [];
  if (!a) return undefined;
  const dt = new Date(Number(a), Number(m) - 1, Number(d));
  if (dt.getFullYear() !== Number(a) || dt.getMonth() !== Number(m) - 1 || dt.getDate() !== Number(d)) return undefined;
  return `${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Monta a prévia: cada linha com os dados prontos ou a lista de erros */
export function montarPrevia(
  texto: string,
  ctx: { unidades: Unidade[]; setores: Setor[]; lideres: Lider[]; cpfsExistentes: string[] },
): Previa {
  const tabela = lerCsv(texto);
  if (tabela.length < 2) return { linhas: [], erroGeral: "A planilha está vazia ou só tem o cabeçalho." };
  const cab = tabela[0].map(normalizar);
  const idx = Object.fromEntries(COLUNAS.map((c) => [c, cab.indexOf(c)])) as Record<(typeof COLUNAS)[number], number>;
  const faltando = OBRIGATORIAS.filter((c) => idx[c] < 0);
  if (faltando.length) return { linhas: [], erroGeral: `Colunas que faltam no cabeçalho: ${faltando.join(", ")}.` };

  const porNome = <T extends { nome: string }>(lista: T[], nome: string) => lista.find((x) => normalizar(x.nome) === normalizar(nome));
  const vistos = new Set(ctx.cpfsExistentes);

  const linhas = tabela.slice(1).map((cols, i): LinhaPrevia => {
    const val = (c: (typeof COLUNAS)[number]) => (idx[c] >= 0 ? (cols[idx[c]] ?? "").trim() : "");
    const erros: string[] = [];
    const nome = val("nome");
    const cpf = soDigitos(val("cpf"));
    if (!nome) erros.push("nome vazio");
    if (!cpfValido(cpf)) erros.push("CPF inválido");
    else if (vistos.has(cpf)) erros.push("CPF já cadastrado ou repetido na planilha");
    const unidade = porNome(ctx.unidades, val("unidade"));
    if (!unidade) erros.push(`unidade "${val("unidade")}" não existe`);
    const setor = porNome(ctx.setores, val("setor"));
    if (!setor) erros.push(`setor "${val("setor")}" não existe`);
    if (!val("cargo")) erros.push("cargo vazio");
    const nomeLider = val("lider");
    const lider = nomeLider ? porNome(ctx.lideres, nomeLider) : undefined;
    if (nomeLider && !lider) erros.push(`líder "${nomeLider}" não existe`);
    const adm = data(val("admissao"));
    if (adm === undefined) erros.push("data de admissão inválida (use dd/mm/aaaa)");
    if (cpfValido(cpf)) vistos.add(cpf);

    return {
      numero: i + 2,
      nome,
      cpf,
      erros,
      dados: erros.length
        ? null
        : { nome, cpf, unidadeId: unidade!.id, setorId: setor!.id, cargo: val("cargo"), liderId: lider?.id ?? null, ativo: true, dataAdmissao: adm ?? null },
    };
  });
  return { linhas, erroGeral: null };
}

/** Planilha modelo (com ";" e BOM, para o Excel abrir com acentos certos) */
export function modeloCsv(): string {
  return "﻿" + [
    "nome;cpf;unidade;setor;cargo;lider;admissao",
    "Maria Exemplo da Silva;000.000.001-91;Hotel Colonial Iguaçu;Recepção;Recepcionista;Marta Oliveira Campos;15/03/2024",
    "João Exemplo Souza;000.000.002-72;Pousada Cataratas;Recepção;Recepcionista;Cláudia Ferreira Nunes;02/08/2023",
  ].join("\r\n") + "\r\n";
}
