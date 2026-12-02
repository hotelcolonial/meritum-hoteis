import { readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { acharCabecalho, campoDaColuna, lerCpf, lerCsv, lerData, lerXlsx, montarRevisao, sugerirSetor, type LinhaPlanilha } from "./importacao";
import { ALFABETO_CODIGO, codigosCsv, codigosPdf, gerarCodigo, normalizarCodigo } from "./ativacao";
import { REGRAS_CARGO_INICIAIS, SETOR_PADRAO_INICIAL, type ConfigCargos } from "./configuracoes";
import { SETORES } from "./demo-seed";

const id = (nome: string) => SETORES.find((s) => s.nome === nome)!.id;
const CARGOS: ConfigCargos = {
  regras: REGRAS_CARGO_INICIAIS.map(([termo, setor]) => ({ termo, setorId: id(setor) })),
  setorPadraoId: id(SETOR_PADRAO_INICIAL),
};
const ctx = (existentes: { nome: string; unidadeId: string; cpf: string | null }[] = []) =>
  ({ unidadeId: "un_colonial", setores: SETORES, lideres: [], cargos: CARGOS, existentes });

describe("colunas da planilha", () => {
  it("reconhece nomes de coluna parecidos", () => {
    expect(["Nome", "NOME COMPLETO", "Colaborador", "Funcionário"].map(campoDaColuna)).toEqual(["nome", "nome", "nome", "nome"]);
    expect(["Data de ingresso", "Admissão", "Dt. Admissao", "Data de contratação"].map(campoDaColuna)).toEqual(["admissao", "admissao", "admissao", "admissao"]);
    expect(["Cargo/Função", "Função", "Cargo"].map(campoDaColuna)).toEqual(["cargo", "cargo", "cargo"]);
    expect(["CPF", "Setor", "Departamento", "Nome do líder", "Gestor"].map(campoDaColuna)).toEqual(["cpf", "setor", "setor", "lider", "lider"]);
    expect(campoDaColuna("Observações")).toBeNull();
  });

  it("acha o cabeçalho abaixo de linhas de título e diz o que falta", () => {
    const linhas: LinhaPlanilha[] = [
      { numero: 1, celulas: ["Hotel Colonial Iguaçu - Quadro de pessoal"] },
      { numero: 3, celulas: ["Nome", "Data de ingresso", "Cargo/Função"] },
      { numero: 4, celulas: ["Ana", "01/02/2024", "Recepcionista"] },
    ];
    expect(acharCabecalho(linhas)).toEqual({ indice: 1, colunas: { nome: 0, admissao: 1, cargo: 2 } });
    expect(acharCabecalho([{ numero: 1, celulas: ["Nome", "Cargo"] }])).toEqual({ faltando: ["admissao"] });
  });
});

describe("valores", () => {
  it("datas: dd/mm/aaaa, dd/mm/aa, ISO, série do Excel; recusa datas impossíveis", () => {
    expect(lerData("15/03/2024")).toBe("2024-03-15");
    expect(lerData("5-3-2024")).toBe("2024-03-05");
    expect(lerData("15/03/24")).toBe("2024-03-15");
    expect(lerData("15/03/98")).toBe("1998-03-15");
    expect(lerData("2024-03-15")).toBe("2024-03-15");
    expect(lerData("2024-03-15T00:00:00")).toBe("2024-03-15");
    expect(lerData("15/03/2024 08:00")).toBe("2024-03-15");
    expect(lerData("45366")).toBe("2024-03-15");
    expect(lerData("31/02/2024")).toBeNull();
    expect(lerData("março de 2024")).toBeNull();
    expect(lerData("01/01/1900")).toBeNull();
  });

  it("CPF: célula numérica sem os zeros da esquerda volta a ter 11 dígitos", () => {
    expect(lerCpf("529.982.247-25")).toBe("52998224725");
    expect(lerCpf("1144477735")).toBe("01144477735");
    expect(lerCpf("1144477735.0")).toBe("01144477735");
  });

  it("CSV com ; ou , aspas e linhas vazias", () => {
    expect(lerCsv('Nome;Cargo\r\n"Silva; Ana";"Chef ""executiva"""\r\n\r\n')).toEqual([
      { numero: 1, celulas: ["Nome", "Cargo"] },
      { numero: 2, celulas: ["Silva; Ana", 'Chef "executiva"'] },
    ]);
    expect(lerCsv("Nome,Cargo\nAna,Garçom").map((l) => l.celulas)).toEqual([["Nome", "Cargo"], ["Ana", "Garçom"]]);
  });
});

describe("setor pelo cargo", () => {
  const setor = (cargo: string) => {
    const s = sugerirSetor(cargo, CARGOS);
    return { setor: SETORES.find((x) => x.id === s.setorId)?.nome, comRegra: !!s.regra };
  };
  it("palavras inteiras, sem acento, e o termo mais longo", () => {
    expect(setor("Recepcionista Noturno")).toEqual({ setor: "Recepção", comRegra: true });
    expect(setor("AUXILIAR DE RESERVAS")).toEqual({ setor: "Recepção", comRegra: true });
    expect(setor("Camareira")).toEqual({ setor: "Governança", comRegra: true });
    expect(setor("Auxiliar de Lavanderia")).toEqual({ setor: "Governança", comRegra: true });
    expect(setor("Garcom")).toEqual({ setor: "Alimentos e Bebidas", comRegra: true });
    expect(setor("Chef de Cozinha")).toEqual({ setor: "Alimentos e Bebidas", comRegra: true });
    expect(setor("Copeira")).toEqual({ setor: "Alimentos e Bebidas", comRegra: true });
    expect(setor("Eletricista")).toEqual({ setor: "Manutenção", comRegra: true });
    expect(setor("Jardineiro")).toEqual({ setor: "Manutenção", comRegra: true });
    // "chefe de recepção": nunca "chef"
    expect(setor("Chefe de Recepção")).toEqual({ setor: "Recepção", comRegra: true });
  });
  it("sem correspondência vai para o setor padrão e fica marcado", () => {
    expect(setor("Gerente Geral")).toEqual({ setor: "Administrativo", comRegra: false });
    expect(setor("Auxiliar Financeiro")).toEqual({ setor: "Administrativo", comRegra: false });
  });
  it("a tabela inicial da migration é a mesma do código", () => {
    const sql = readFileSync("supabase/migrations/20261202150000_carreiras_ativacao.sql", "utf8");
    const doSql = [...sql.matchAll(/\(\d+, '([^']+)', '([^']+)'\)/g)].map((m) => [m[1], m[2]]);
    expect(doSql).toEqual(REGRAS_CARGO_INICIAIS);
  });
});

describe("revisão", () => {
  const planilha = (...dados: string[][]): LinhaPlanilha[] =>
    [["Nome", "Admissão", "Cargo"], ...dados].map((celulas, i) => ({ numero: i + 1, celulas }));

  it("monta as linhas, sugere o setor e marca erros e cargos sem correspondência", () => {
    const r = montarRevisao(planilha(
      ["Ana  Souza", "02/01/2024", "Recepcionista"],
      ["Bruno Lima", "", "Garçom"],
      ["Carla Dias", "10/10/2023", "Gerente"],
      ["ana souza", "03/03/2024", "Camareira"],
      ["Dênis Já Cadastrado", "01/01/2020", "Copeiro"],
    ), ctx([{ nome: "Denis Ja Cadastrado", unidadeId: "un_colonial", cpf: null }]));
    expect(r.erroGeral).toBeNull();
    expect(r.linhas.map((l) => [l.numero, l.nome, l.admissao, l.erros, l.semCorrespondencia])).toEqual([
      [2, "Ana Souza", "2024-01-02", [], false],
      [3, "Bruno Lima", null, ["data de admissão vazia"], false],
      [4, "Carla Dias", "2023-10-10", [], true],
      [5, "ana souza", "2024-03-03", ["repetido na planilha (mesmo nome)"], false],
      [6, "Dênis Já Cadastrado", "2020-01-01", ["já cadastrado nesta unidade (mesmo nome)"], false],
    ]);
    expect(r.linhas[0].setorId).toBe(id("Recepção"));
    expect(r.linhas[2].setorId).toBe(id("Administrativo"));
    expect(r.linhas.every((l) => l.liderId === null && l.cpf === null)).toBe(true);
  });

  it("mesmo nome em outra unidade não é duplicado", () => {
    const r = montarRevisao(planilha(["Ana Souza", "02/01/2024", "Recepcionista"]), ctx([{ nome: "Ana Souza", unidadeId: "un_pousada", cpf: null }]));
    expect(r.linhas[0].erros).toEqual([]);
  });

  it("explica quando faltam colunas", () => {
    const r = montarRevisao([{ numero: 1, celulas: ["Nome", "Cargo"] }, { numero: 2, celulas: ["Ana", "Chef"] }], ctx());
    expect(r.erroGeral).toContain("data de admissão");
  });
});

/* ---------- XLSX montado no teste (zip com arquivos "stored" e "deflate") ---------- */

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

function zip(arquivos: Record<string, string>, comprimir: boolean): ArrayBuffer {
  const locais: Buffer[] = [];
  const centrais: Buffer[] = [];
  let pos = 0;
  for (const [nome, texto] of Object.entries(arquivos)) {
    const dados = Buffer.from(texto, "utf8");
    const corpo = comprimir ? deflateRawSync(dados) : dados;
    const n = Buffer.from(nome, "utf8");
    const cab = Buffer.alloc(30);
    cab.writeUInt32LE(0x04034b50, 0); cab.writeUInt16LE(20, 4); cab.writeUInt16LE(comprimir ? 8 : 0, 8);
    cab.writeUInt32LE(crc32(dados), 14); cab.writeUInt32LE(corpo.length, 18); cab.writeUInt32LE(dados.length, 22); cab.writeUInt16LE(n.length, 26);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(comprimir ? 8 : 0, 10);
    cen.writeUInt32LE(crc32(dados), 16); cen.writeUInt32LE(corpo.length, 20); cen.writeUInt32LE(dados.length, 24); cen.writeUInt16LE(n.length, 28);
    cen.writeUInt32LE(pos, 42);
    locais.push(cab, n, corpo);
    centrais.push(cen, n);
    pos += cab.length + n.length + corpo.length;
  }
  const central = Buffer.concat(centrais);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(Object.keys(arquivos).length, 8); fim.writeUInt16LE(Object.keys(arquivos).length, 10);
  fim.writeUInt32LE(central.length, 12); fim.writeUInt32LE(pos, 16);
  const tudo = Buffer.concat([...locais, central, fim]);
  return tudo.buffer.slice(tudo.byteOffset, tudo.byteOffset + tudo.length) as ArrayBuffer;
}

const XLSX = {
  "[Content_Types].xml": "<Types/>",
  "xl/workbook.xml": '<workbook xmlns:r="r"><sheets><sheet name="Pessoal" sheetId="1" r:id="rId7"/></sheets></workbook>',
  "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="rId7" Type="x" Target="worksheets/folha2.xml"/></Relationships>',
  "xl/sharedStrings.xml": "<sst><si><t>Nome</t></si><si><t>Data de ingresso</t></si><si><r><t>Cargo/</t></r><r><t>Função</t></r></si><si><t>João &amp; Silva</t></si><si><t>Camareira</t></si></sst>",
  "xl/worksheets/folha2.xml":
    '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Quadro</t></is></c></row>' +
    '<row r="3"><c r="A3" t="s"><v>0</v></c><c r="B3" t="s"><v>1</v></c><c r="C3" t="s"><v>2</v></c></row>' +
    '<row r="4"><c r="A4" t="s"><v>3</v></c><c r="B4" s="1"><v>45366</v></c><c r="C4" t="s"><v>4</v></c></row>' +
    '<row r="5"><c r="A5" t="inlineStr"><is><t>Maria</t></is></c><c r="C5" t="inlineStr"><is><t>Garçom</t></is></c></row></sheetData></worksheet>',
};

describe("XLSX", () => {
  for (const comprimir of [false, true]) {
    it(`lê a primeira aba, textos compartilhados, datas em série e células faltando (${comprimir ? "deflate" : "stored"})`, async () => {
      const linhas = await lerXlsx(zip(XLSX, comprimir));
      expect(linhas).toEqual([
        { numero: 1, celulas: ["Quadro"] },
        { numero: 3, celulas: ["Nome", "Data de ingresso", "Cargo/Função"] },
        { numero: 4, celulas: ["João & Silva", "45366", "Camareira"] },
        { numero: 5, celulas: ["Maria", "", "Garçom"] },
      ]);
      const r = montarRevisao(linhas, ctx());
      expect(r.linhas.map((l) => [l.nome, l.admissao, l.erros])).toEqual([
        ["João & Silva", "2024-03-15", []],
        ["Maria", null, ["data de admissão vazia"]],
      ]);
    });
  }
});

describe("códigos de ativação", () => {
  it("só usam o alfabeto sem caracteres ambíguos", () => {
    expect(ALFABETO_CODIGO).not.toMatch(/[01ILO]/);
    const codigos = Array.from({ length: 500 }, () => gerarCodigo((n) => Math.floor(Math.random() * n)));
    expect(codigos.every((c) => c.length === 6 && [...c].every((x) => ALFABETO_CODIGO.includes(x)))).toBe(true);
  });

  it("normaliza o que a pessoa digita", () => {
    expect(normalizarCodigo(" mrt 247 ")).toBe("MRT247");
    expect(normalizarCodigo("MRT-247")).toBe("MRT247");
    expect(normalizarCodigo("MRT24")).toBeNull();
    expect(normalizarCodigo("MRT240")).toBeNull(); // 0 não existe no alfabeto
  });

  const itens = [
    { colaboradorId: "a", nome: "=HYPERLINK(\"x\")", setor: "Recepção", codigo: "MRT247", expiraEm: "2027-01-01" },
    { colaboradorId: "b", nome: "Ana Souza", setor: "Governança", codigo: "PQW358", expiraEm: "2027-01-01" },
  ];

  it("CSV com cabeçalho e proteção contra fórmulas", () => {
    const csv = codigosCsv(itens);
    expect(csv.startsWith("﻿nome;setor;codigo")).toBe(true);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain("Ana Souza;Governança;PQW358");
  });

  it("PDF válido, com uma página para poucos códigos e mais páginas para muitos", () => {
    const texto = (b: Uint8Array) => Buffer.from(b).toString("latin1");
    const um = texto(codigosPdf(itens, { unidade: "Hotel Colonial Iguaçu", geradoEm: "2026-12-02", endereco: "exemplo.com/jobs/colaborador" }));
    expect(um.startsWith("%PDF-")).toBe(true);
    expect(um.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(um).toContain("/Count 1");
    expect(um).toContain("MRT 247");
    const muitos = Array.from({ length: 40 }, (_, i) => ({ ...itens[1], colaboradorId: String(i) }));
    expect(texto(codigosPdf(muitos, { unidade: "X", geradoEm: "2026-12-02", endereco: "e" }))).toMatch(/\/Count [3-9]/);
  });
});
