/**
 * Testa as migrations num Postgres em memória (PGlite), sem tocar no banco real: estrutura das tabelas, regra dos
 * 5 respondentes, resposta dupla, limite de tentativas e permissões (anon e service_role).
 * O mesmo vale para o banco real no teste de integração (src/lib/jobs/server/supabase.integracao.test.ts).
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const PASTA = path.join(__dirname, "migrations");
let db: PGlite;
const q = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await db.query<T>(sql, p)).rows;

let unidade: string, setor: string, lider: string, ciclo: string;
const colaboradores: string[] = [];
const RESP = JSON.stringify({ carga_1: 4, carga_2: 2, lideranca_1: 5 });

beforeAll(async () => {
  db = new PGlite();
  // Papéis que o Supabase já cria
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    grant usage on schema public to anon, authenticated, service_role;
  `);
  for (const f of readdirSync(PASTA).filter((x) => x.endsWith(".sql")).sort()) await db.exec(readFileSync(path.join(PASTA, f), "utf8"));

  unidade = (await q<{ id: string }>("select id from unidades where nome = 'Pousada Cataratas'"))[0].id;
  setor = (await q<{ id: string }>("select id from setores where nome = 'Recepção'"))[0].id;
  lider = (await q<{ id: string }>("insert into lideres (nome, unidade_id, setor_id) values ('Líder', $1, $2) returning id", [unidade, setor]))[0].id;
  ciclo = (await q<{ id: string }>("insert into ciclos (titulo, inicio, fim, unidade_ids, status) values ('C', '2026-01-01', '2026-12-31', array[$1::uuid], 'aberto') returning id", [unidade]))[0].id;
  for (let i = 0; i < 6; i++) {
    const r = await q<{ id: string }>("insert into colaboradores (nome, cpf, unidade_id, setor_id, cargo, lider_id) values ('C', $1, $2, $3, 'x', $4) returning id", [String(10000000000 + i), unidade, setor, lider]);
    colaboradores.push(r[0].id);
  }
});

const colunas = async (t: string) => (await q<{ column_name: string; data_type: string }>("select column_name, data_type from information_schema.columns where table_schema = 'public' and table_name = $1", [t]));

describe("migrations (banco em memória)", () => {
  it("dados iniciais: só as 2 unidades e os 5 setores", async () => {
    expect((await q<{ nome: string }>("select nome from unidades order by nome")).map((r) => r.nome)).toEqual(["Hotel Colonial Iguaçu", "Pousada Cataratas"]);
    expect((await q("select 1 from setores")).length).toBe(5);
  });

  it("respostas e comentarios: sem colaborador_id e sem data/hora", async () => {
    for (const t of ["respostas", "comentarios"]) {
      const c = await colunas(t);
      expect(c.map((x) => x.column_name).sort()).toEqual(["ciclo_id", "id", "lider_id", "pergunta_id", "setor_id", "unidade_id", "valor"].filter((n) => t === "respostas" || n !== "pergunta_id").sort());
      expect(c.some((x) => /date|time/.test(x.data_type))).toBe(false);
    }
  });

  it("denúncias: só a data (tipo date), sem hora", async () => {
    const c = await colunas("denuncias");
    expect(c.filter((x) => /time/.test(x.data_type))).toEqual([]);
    expect(c.find((x) => x.column_name === "criada_em")?.data_type).toBe("date");
  });

  it("aviso de privacidade: versão e data (sem hora), as duas juntas", async () => {
    const c = await colunas("colaboradores");
    expect(c.find((x) => x.column_name === "aviso_privacidade_ciencia_em")?.data_type).toBe("date");
    const id = colaboradores[0];
    await q("update colaboradores set aviso_privacidade_versao = '1.0', aviso_privacidade_ciencia_em = current_date where id = $1", [id]);
    await expect(q("update colaboradores set aviso_privacidade_ciencia_em = null where id = $1", [id])).rejects.toThrow(/aviso_privacidade/);
    await expect(q("update colaboradores set aviso_privacidade_versao = 'x' where id = $1", [id])).rejects.toThrow(/aviso_privacidade/);
    await q("update colaboradores set aviso_privacidade_versao = null, aviso_privacidade_ciencia_em = null where id = $1", [id]);
  });

  it("com 4 respondentes não sai nada; com 5 sai o agregado; não responde duas vezes", async () => {
    for (let i = 0; i < 4; i++) await q("select avaliacao_responder($1, $2, $3, $4)", [ciclo, colaboradores[i], RESP, i === 0 ? "Comentário" : ""]);
    expect((await q<{ r: unknown }>("select avaliacao_agregado($1) as r", [ciclo]))[0].r).toBeNull();
    expect((await q<{ r: unknown }>("select avaliacao_agregado($1, null, null, $2) as r", [ciclo, lider]))[0].r).toBeNull();
    expect(await q("select * from avaliacao_comentarios($1)", [ciclo])).toEqual([]);
    const lid4 = (await q<{ r: { linhas: unknown[]; ha_ocultos: boolean } }>("select avaliacao_lideranca($1) as r", [ciclo]))[0].r;
    expect(lid4).toEqual({ linhas: [], ha_ocultos: true });

    await q("select avaliacao_responder($1, $2, $3, $4)", [ciclo, colaboradores[4], RESP, "Outro"]);
    const r = (await q<{ r: { respondentes: number; perguntas: Record<string, number> } }>("select avaliacao_agregado($1) as r", [ciclo]))[0].r;
    expect(r.respondentes).toBe(5);
    expect(r.perguntas).toEqual({ carga_1: 4, carga_2: 2, lideranca_1: 5 });
    expect((await q("select * from avaliacao_comentarios($1)", [ciclo])).length).toBe(2);

    await expect(q("select avaliacao_responder($1, $2, $3, '')", [ciclo, colaboradores[0], RESP])).rejects.toThrow("ja_respondeu");
    // Participação e respostas na mesma transação, mas todas as linhas do ciclo ficam com o mesmo xmin
    const xmins = await q<{ n: number }>("select count(distinct xmin::text)::int as n from (select xmin from participacoes union all select xmin from respostas union all select xmin from comentarios) x");
    expect(xmins[0].n).toBe(1);
  });

  it("5 erros seguidos bloqueiam; acerto zera", async () => {
    const falhas = [];
    for (let i = 0; i < 5; i++) falhas.push((await q<{ b: boolean }>("select login_falhou('k') as b"))[0].b);
    expect(falhas).toEqual([false, false, false, false, true]);
    expect((await q<{ b: boolean }>("select login_bloqueado('k') as b"))[0].b).toBe(true);
    await q("select login_acertou('k')");
    expect((await q<{ b: boolean }>("select login_bloqueado('k') as b"))[0].b).toBe(false);
  });

  it("service_role: não lê respostas, comentários nem tentativas; não apaga denúncias; executa as funções", async () => {
    await db.exec("set role service_role");
    try {
      for (const t of ["respostas", "comentarios", "tentativas_login"]) await expect(q(`select * from public.${t}`)).rejects.toThrow(/permission denied/);
      await expect(q("delete from public.denuncias")).rejects.toThrow(/permission denied/);
      await expect(q("update public.auditoria_denuncia set detalhe = ''")).rejects.toThrow(/permission denied/);
      expect((await q<{ ok: boolean }>("select public.avaliacao_agregado($1) is not null as ok", [ciclo]))[0].ok).toBe(true);
    } finally {
      await db.exec("reset role");
    }
  });

  it("anon e authenticated: nenhuma tabela e nenhuma função", async () => {
    const tabelas = (await q<{ t: string }>("select tablename as t from pg_tables where schemaname = 'public'")).map((r) => r.t);
    expect(tabelas.length).toBe(17);
    for (const papel of ["anon", "authenticated"]) {
      await db.exec(`set role ${papel}`);
      try {
        for (const t of tabelas) await expect(q(`select * from public.${t}`)).rejects.toThrow(/permission denied/);
        await expect(q("select public.avaliacao_agregado(gen_random_uuid())")).rejects.toThrow(/permission denied/);
      } finally {
        await db.exec("reset role");
      }
    }
    const semRls = await q("select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity");
    expect(semRls).toEqual([]);
    expect(await q("select 1 from pg_policies where schemaname = 'public'")).toEqual([]);
  });
});
