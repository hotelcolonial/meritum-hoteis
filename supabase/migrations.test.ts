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

  it("configurações: valores iniciais, versão 1 do questionário e ciclos com a versão", async () => {
    const c = (await q<Record<string, unknown>>("select * from configuracoes"))[0];
    expect(c).toMatchObject({ encarregado_nome: "Setor de Recursos Humanos", encarregado_email: "rh@meritumhoteis.com.br", guarda_cadastro_anos: 5, guarda_avaliacoes_anos: 5, prazo_retorno_dias: 7, prazo_conclusao_dias: 30, aviso_versao: "1.0" });
    const v = await q<{ versao: number; dimensoes: { perguntas: unknown[] }[] }>("select versao, dimensoes from questionario_versoes");
    expect(v.map((x) => x.versao)).toEqual([1]);
    expect(v[0].dimensoes.flatMap((d) => d.perguntas).length).toBe(21);
    expect((await q<{ v: number }>("select questionario_versao as v from ciclos where id = $1", [ciclo]))[0].v).toBe(1);
    await expect(q("insert into configuracoes (id, encarregado_nome, encarregado_email, guarda_cadastro_anos, guarda_avaliacoes_anos, prazo_retorno_dias, prazo_conclusao_dias, aviso_versao, aviso_versao_em) select 2, encarregado_nome, encarregado_email, guarda_cadastro_anos, guarda_avaliacoes_anos, prazo_retorno_dias, prazo_conclusao_dias, aviso_versao, aviso_versao_em from configuracoes")).rejects.toThrow();
  });

  it("configuracoes_salvar: só RH, sobe a versão do aviso e grava o histórico; questionario_salvar: bloqueado com ciclo aberto", async () => {
    const rh = (await q<{ id: string }>("insert into usuarios_internos (nome, email, papel, senha_hash) values ('RH', 'rh@teste.invalid', 'rh', 'x') returning id"))[0].id;
    const dir = (await q<{ id: string }>("insert into usuarios_internos (nome, email, papel, senha_hash) values ('Dir', 'dir@teste.invalid', 'diretoria', 'x') returning id"))[0].id;
    const valores = JSON.stringify({ encarregado_nome: "Fulana", encarregado_email: "fulana@teste.invalid", guarda_cadastro_anos: 6, guarda_avaliacoes_anos: 5 });
    const mud = JSON.stringify([{ campo: "Encarregado de dados", de: "Setor de Recursos Humanos", para: "Fulana" }]);
    await expect(q("select configuracoes_salvar($1, 'privacidade', $2, $3)", [dir, valores, mud])).rejects.toThrow("sem_permissao");
    await q("select configuracoes_salvar($1, 'privacidade', $2, $3)", [rh, valores, mud]);
    expect((await q("select encarregado_nome, guarda_cadastro_anos, aviso_versao from configuracoes"))[0]).toEqual({ encarregado_nome: "Fulana", guarda_cadastro_anos: 6, aviso_versao: "1.1" });
    await q("select configuracoes_salvar($1, 'canal', $2, $3)", [rh, JSON.stringify({ prazo_retorno_dias: 5, prazo_conclusao_dias: 20 }), JSON.stringify([{ campo: "x", de: "7 dias", para: "5 dias" }])]);
    expect((await q("select prazo_retorno_dias, prazo_conclusao_dias, aviso_versao from configuracoes"))[0]).toEqual({ prazo_retorno_dias: 5, prazo_conclusao_dias: 20, aviso_versao: "1.1" });
    // Conclusão menor que o primeiro retorno: o banco recusa
    await expect(q("select configuracoes_salvar($1, 'canal', $2, $3)", [rh, JSON.stringify({ prazo_retorno_dias: 10, prazo_conclusao_dias: 5 }), mud])).rejects.toThrow();
    const h = await q<{ secao: string; usuario_nome: string; mudancas: { campo: string }[] }>("select secao, usuario_nome, mudancas from configuracoes_historico order by em, secao desc");
    expect(h.map((x) => x.secao)).toEqual(["privacidade", "canal"]);
    expect(h[0].usuario_nome).toBe("RH");
    expect(h[0].mudancas.map((m) => m.campo)).toEqual(["Encarregado de dados", "Versão do Aviso de Privacidade"]);

    // O ciclo do teste está aberto: questionário bloqueado
    const dims = (await q<{ d: unknown }>("select dimensoes as d from questionario_versoes where versao = 1"))[0].d;
    await expect(q("select questionario_salvar($1, $2, $3, 1)", [rh, JSON.stringify(dims), mud])).rejects.toThrow("ciclo_aberto");
    await q("update ciclos set status = 'encerrado' where id = $1", [ciclo]);
    try {
      await expect(q("select questionario_salvar($1, $2, $3, 0)", [rh, JSON.stringify(dims), mud])).rejects.toThrow("versao_mudou");
      const v = (await q<{ v: number }>("select (questionario_salvar($1, $2, $3, 1)).versao as v", [rh, JSON.stringify(dims), mud]))[0].v;
      expect(v).toBe(2);
      expect((await q<{ n: number }>("select count(*)::int as n from configuracoes_historico where secao = 'questionario'"))[0].n).toBe(1);
    } finally {
      await q("update ciclos set status = 'aberto' where id = $1", [ciclo]);
    }
  });

  it("CPF opcional até a ativação (único quando existe); setor pelo cargo com os valores iniciais", async () => {
    const a = (await q<{ id: string }>("insert into colaboradores (nome, unidade_id, setor_id, cargo) values ('Sem CPF 1', $1, $2, 'x') returning id", [unidade, setor]))[0].id;
    await q("insert into colaboradores (nome, unidade_id, setor_id, cargo) values ('Sem CPF 2', $1, $2, 'x')", [unidade, setor]);
    await expect(q("update colaboradores set cpf = '10000000000' where id = $1", [a])).rejects.toThrow(/unique|duplicate/);
    await q("delete from colaboradores where nome like 'Sem CPF%'");
    const c = (await q<{ cargos_setores: { termo: string; setor_id: string }[]; padrao: string }>("select cargos_setores, (select nome from setores where id = setor_padrao_id) as padrao from configuracoes"))[0];
    expect(c.padrao).toBe("Administrativo");
    const setores = new Map((await q<{ id: string; nome: string }>("select id, nome from setores")).map((s) => [s.id, s.nome]));
    const de = (termo: string) => setores.get(c.cargos_setores.find((r) => r.termo === termo)!.setor_id);
    expect([de("recepcionista"), de("camareira"), de("garçom"), de("eletricista")]).toEqual(["Recepção", "Governança", "Alimentos e Bebidas", "Manutenção"]);
    // Salvar pela função: setor inexistente é recusado; o histórico registra a seção 'cargos'
    const rh = (await q<{ id: string }>("select id from usuarios_internos where papel = 'rh'"))[0].id;
    const mud = JSON.stringify([{ campo: "Recepção", de: "a", para: "b" }]);
    await expect(q("select configuracoes_salvar($1, 'cargos', $2, $3)", [rh, JSON.stringify({ cargos_setores: [{ termo: "x", setor_id: lider }], setor_padrao_id: setor }), mud])).rejects.toThrow("cargos");
    await q("select configuracoes_salvar($1, 'cargos', $2, $3)", [rh, JSON.stringify({ cargos_setores: [{ termo: "recepcionista", setor_id: setor }], setor_padrao_id: setor }), mud]);
    expect((await q<{ n: number }>("select jsonb_array_length(cargos_setores)::int as n from configuracoes"))[0].n).toBe(1);
    expect((await q<{ s: string }>("select secao as s from configuracoes_historico order by em desc limit 1"))[0].s).toBe("cargos");
  });

  it("código de ativação: só RH gera; vale uma vez; CPF único; vencido não vale; gerar de novo invalida o anterior", async () => {
    const rh = (await q<{ id: string }>("select id from usuarios_internos where papel = 'rh'"))[0].id;
    const dir = (await q<{ id: string }>("select id from usuarios_internos where papel = 'diretoria'"))[0].id;
    const novo = async (nome: string) => (await q<{ id: string }>("insert into colaboradores (nome, unidade_id, setor_id, cargo) values ($1, $2, $3, 'x') returning id", [nome, unidade, setor]))[0].id;
    const a = await novo("Ativa A"), b = await novo("Ativa B");
    const h = (c: string) => c.repeat(64);
    const gerar = (usuario: string, lista: [string, string][]) => q<{ d: string }>("select ativacao_gerar($1, $2)::text as d", [usuario, JSON.stringify(lista.map(([colaborador_id, codigo_hash]) => ({ colaborador_id, codigo_hash })))]);
    await expect(gerar(dir, [[a, h("a")]])).rejects.toThrow("sem_permissao");
    // Quem já tem senha não recebe código
    await q("update colaboradores set senha_hash = 'x' where id = $1", [colaboradores[5]]);
    await expect(gerar(rh, [[colaboradores[5], h("c")]])).rejects.toThrow("colaborador");
    const validade = (await gerar(rh, [[a, h("a")], [b, h("b")]]))[0].d;
    expect(validade).toBe((await q<{ d: string }>("select (carreiras_hoje() + 30)::text as d"))[0].d);
    // Mesmo hash para duas pessoas: recusado (o servidor sorteia de novo)
    await expect(gerar(rh, [[b, h("a")]])).rejects.toThrow(/unique|duplicate/);

    const conferir = async (hash: string) => (await q<{ n: string | null }>("select ativacao_conferir($1) as n", [hash]))[0].n;
    expect(await conferir(h("a"))).toBe("Ativa A");
    expect(await conferir(h("f"))).toBeNull();
    const aviso = (await q<{ v: string }>("select aviso_versao as v from configuracoes"))[0].v;
    const concluir = (hash: string, cpf: string, versao = aviso) => q<{ id: string }>("select ativacao_concluir($1, $2, 'hash-senha', $3) as id", [hash, cpf, versao]);
    await expect(concluir(h("a"), "52998224725", "0.1")).rejects.toThrow("aviso");
    // CPF de outra pessoa: recusado, e o código continua valendo
    await expect(concluir(h("a"), "10000000000")).rejects.toThrow("cpf_duplicado");
    expect((await concluir(h("a"), "52998224725"))[0].id).toBe(a);
    const colab = (await q("select cpf, senha_hash, troca_senha, aviso_privacidade_versao from colaboradores where id = $1", [a]))[0];
    expect(colab).toEqual({ cpf: "52998224725", senha_hash: "hash-senha", troca_senha: false, aviso_privacidade_versao: aviso });
    // Usado: não serve de novo (nem para conferir)
    await expect(concluir(h("a"), "11144477735")).rejects.toThrow("codigo");
    expect(await conferir(h("a"))).toBeNull();

    // Cadastro que já tem CPF: precisa ser o mesmo
    await q("update colaboradores set cpf = '11144477735' where id = $1", [b]);
    await expect(concluir(h("b"), "39053344705")).rejects.toThrow("cpf_diferente");
    // Gerar de novo invalida o anterior
    await gerar(rh, [[b, h("d")]]);
    expect(await conferir(h("b"))).toBeNull();
    // Vencido: não vale
    await q("update codigos_ativacao set expira_em = carreiras_hoje() - 1 where colaborador_id = $1", [b]);
    expect(await conferir(h("d"))).toBeNull();
    await expect(concluir(h("d"), "11144477735")).rejects.toThrow("codigo");
    // Desativado também não
    await q("update codigos_ativacao set expira_em = carreiras_hoje() where colaborador_id = $1", [b]);
    await q("update colaboradores set ativo = false where id = $1", [b]);
    expect(await conferir(h("d"))).toBeNull();
    await q("delete from colaboradores where id = any($1)", [[a, b]]);
    await q("update colaboradores set senha_hash = null where id = $1", [colaboradores[5]]);
    expect((await q("select 1 from codigos_ativacao")).length).toBe(0);
  });

  it("limite do código de ativação: 5 erros no mesmo endereço bloqueiam; 30 no total bloqueiam todos", async () => {
    const falhas = [];
    for (let i = 0; i < 5; i++) falhas.push((await q<{ b: boolean }>("select ativacao_falhou('ip1') as b"))[0].b);
    expect(falhas).toEqual([false, false, false, false, true]);
    expect((await q<{ b: boolean }>("select ativacao_bloqueada('ip1') as b"))[0].b).toBe(true);
    expect((await q<{ b: boolean }>("select ativacao_bloqueada('ip2') as b"))[0].b).toBe(false);
    // Endereços diferentes, 30 erros no total: bloqueia todos
    for (let i = 0; i < 25; i++) await q("select ativacao_falhou($1)", [`ipx${i}`]);
    expect((await q<{ b: boolean }>("select ativacao_bloqueada('ip2') as b"))[0].b).toBe(true);
    await q("delete from tentativas_login");
  });

  it("liderança: respostas de quem não tem líder não entram (nem como grupo)", async () => {
    const c2 = (await q<{ id: string }>("insert into ciclos (titulo, inicio, fim, unidade_ids, status) values ('C2', '2026-01-01', '2026-12-31', array[$1::uuid], 'encerrado') returning id", [unidade]))[0].id;
    for (let i = 0; i < 5; i++) await q("insert into respostas (ciclo_id, lider_id, unidade_id, setor_id, pergunta_id, valor) values ($1, null, $2, $3, 'lideranca_1', 4)", [c2, unidade, setor]);
    expect((await q<{ r: unknown }>("select avaliacao_lideranca($1) as r", [c2]))[0].r).toEqual({ linhas: [], ha_ocultos: false });
    // No resultado da unidade, contam normalmente
    expect((await q<{ n: number }>("select (avaliacao_agregado($1, $2) ->> 'respondentes')::int as n", [c2, unidade]))[0].n).toBe(5);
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
      // Códigos de ativação: só se há código e até quando vale; o hash, nunca
      await expect(q("select codigo_hash from public.codigos_ativacao")).rejects.toThrow(/permission denied/);
      await expect(q("select * from public.codigos_ativacao")).rejects.toThrow(/permission denied/);
      await q("select colaborador_id, expira_em from public.codigos_ativacao");
      for (const sql of ["update public.codigos_ativacao set expira_em = current_date", "delete from public.codigos_ativacao", "insert into public.codigos_ativacao values (gen_random_uuid(), repeat('a', 64), current_date)"]) await expect(q(sql)).rejects.toThrow(/permission denied/);
      for (const t of ["respostas", "comentarios", "tentativas_login"]) await expect(q(`select * from public.${t}`)).rejects.toThrow(/permission denied/);
      await expect(q("delete from public.denuncias")).rejects.toThrow(/permission denied/);
      await expect(q("update public.auditoria_denuncia set detalhe = ''")).rejects.toThrow(/permission denied/);
      // Configurações: só leitura direta (escrita só pelas funções, com o histórico)
      expect((await q("select 1 from public.configuracoes")).length).toBe(1);
      for (const sql of ["update public.configuracoes set prazo_retorno_dias = 1", "insert into public.questionario_versoes (versao, dimensoes) values (99, '[1]')", "delete from public.configuracoes_historico"]) await expect(q(sql)).rejects.toThrow(/permission denied/);
      expect((await q<{ ok: boolean }>("select public.avaliacao_agregado($1) is not null as ok", [ciclo]))[0].ok).toBe(true);
    } finally {
      await db.exec("reset role");
    }
  });

  it("anon e authenticated: nenhuma tabela e nenhuma função", async () => {
    const tabelas = (await q<{ t: string }>("select tablename as t from pg_tables where schemaname = 'public'")).map((r) => r.t);
    expect(tabelas.length).toBe(21);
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
