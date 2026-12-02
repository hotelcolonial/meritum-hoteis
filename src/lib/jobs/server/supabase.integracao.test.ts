/**
 * Teste de integração com o SUPABASE REAL (npm run test:supabase). Caminho completo, como no navegador:
 * repositório HTTP → rota /api/jobs (tratarPedido) → Supabase com a chave secreta. Nada de dados fictícios no
 * banco além dos criados aqui (nomes "TESTE", e-mails @teste.invalid), e no fim TUDO o que o teste criou é apagado
 * (confere que cada tabela volta à contagem do início).
 *
 * Também cobre os testes do modo demo (demo-repo.test.ts) contra a implementação HTTP/Supabase.
 */
import { spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import path from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { criarHttpRepo } from "../http-repo";
import { digitosVerificadores } from "../cpf";
import { CONFIG_INICIAL, QUESTIONARIO_INICIAL } from "../configuracoes";
import { PERGUNTAS } from "../questionario";
import type { JobsRepo } from "../repo";
import type { ID } from "../types";
import { tratarPedido } from "./rota";
import { hojeBrasil } from "./seguranca";
import { db } from "./supabase";

const RAIZ = path.resolve(__dirname, "../../../..");
process.loadEnvFile(path.join(RAIZ, ".env.local"));
const URL_SUPABASE = process.env.SUPABASE_URL!;
const CHAVE_ANON = process.env.SUPABASE_ANON_KEY ?? process.env.SUPABASE_PUBLISHABLE_KEY;

const ORIGEM = "https://teste.meritum.local";
const MARCA = `t${Date.now().toString(36)}`;
const TABELAS = ["unidades", "setores", "lideres", "colaboradores", "usuarios_internos", "sessoes", "tentativas_login", "vagas", "denuncias", "mensagens_denuncia", "notas_denuncia", "auditoria_denuncia", "ciclos", "participacoes", "respostas", "comentarios", "acoes", "configuracoes", "questionario_versoes", "configuracoes_historico"];

/* ---------- Banco direto (só para preparar, conferir e limpar) ---------- */

let banco: pg.Client;
const sql = async <T = Record<string, unknown>>(q: string, p: unknown[] = []) => (await banco.query(q, p)).rows as T[];
async function contagens() {
  const r: Record<string, number> = {};
  for (const t of TABELAS) r[t] = Number((await sql<{ n: string }>(`select count(*) as n from public.${t}`))[0].n);
  return r;
}
let inicio: Record<string, number>;
/** Configurações e última versão do questionário antes do teste (restauradas no fim) */
let configInicio: Record<string, unknown>;
let questionarioInicio: number;
/** Versão do Aviso de Privacidade em vigor no banco (os testes usam a que estiver valendo) */
let AVISO_PRIVACIDADE_VERSAO: string;

/* ---------- "Navegador": cookies por pessoa, pedidos passando pela rota ---------- */

function navegador(origem = ORIGEM) {
  const jar = new Map<string, string>();
  const ultimosCookies: string[] = [];
  const f = async (url: string, init: RequestInit) => {
    const metodo = url.split("/").pop()!;
    const headers = new Headers(init.headers);
    headers.set("origin", origem);
    headers.set("host", "teste.meritum.local");
    headers.set("sec-fetch-site", "same-origin");
    if (jar.size) headers.set("cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "));
    const res = await tratarPedido(new Request(ORIGEM + url, { method: "POST", headers, body: init.body as string }), metodo);
    for (const c of res.headers.getSetCookie()) {
      ultimosCookies.push(c);
      const [kv] = c.split(";");
      const i = kv.indexOf("=");
      if (/Max-Age=0/.test(c)) jar.delete(kv.slice(0, i));
      else jar.set(kv.slice(0, i), kv.slice(i + 1));
    }
    return res;
  };
  return { repo: criarHttpRepo(f), jar, ultimosCookies };
}

/* ---------- Dados de teste ---------- */

let seq = 0;
function cpfTeste(): string {
  const base = `9${String(Date.now() % 1e6).padStart(6, "0")}${String(seq++).padStart(2, "0")}`.slice(0, 9);
  return base + digitosVerificadores(base);
}
const todasCom = (v: number) => Object.fromEntries(PERGUNTAS.map((p) => [p.id, v]));
const hmac = (tipo: string, valor: string) => createHmac("sha256", process.env.SUPABASE_SECRET_KEY!).update(`${tipo}:${valor}`).digest("hex");

const criados = { ciclos: [] as ID[], denuncias: [] as ID[], vagas: [] as ID[], acoes: [] as ID[], colaboradores: [] as ID[], lideres: [] as ID[], cpfs: [] as string[], emails: [] as string[], protocolos: [] as string[] };

/** Roda o script de admin respondendo às perguntas; devolve a senha temporária */
function criarAdmin(nome: string, email: string, papel: "rh" | "diretoria"): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [path.join(RAIZ, "scripts", "criar-admin.mjs")], { cwd: RAIZ });
    let saida = "";
    const respostas: [string, string][] = [["Nome completo:", nome], ["E-mail:", email], ["Papel", papel]];
    p.stdout.on("data", (b) => {
      saida += String(b);
      while (respostas.length && saida.includes(respostas[0][0])) p.stdin.write(respostas.shift()![1] + "\n");
    });
    p.stderr.on("data", (b) => { saida += String(b); });
    p.on("close", (code) => {
      const m = saida.match(/Senha temporária: (\S+)/);
      if (code === 0 && m) resolve(m[1]);
      else reject(new Error(`criar-admin falhou (${code})`));
    });
  });
}

let rh: JobsRepo, diretoria: JobsRepo;
let pousada: ID, colonial: ID, recepcao: ID, governanca: ID;
let lider1: ID, lider2: ID;
/** 5 colaboradores com o líder 1 e 1 com o líder 2, todos na Pousada */
const equipe: { id: ID; cpf: string; admissao: string; repo: JobsRepo }[] = [];
const EMAIL_RH = `rh-${MARCA}@teste.invalid`;
const EMAIL_DIR = `diretoria-${MARCA}@teste.invalid`;

beforeAll(async () => {
  banco = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await banco.connect();
  inicio = await contagens();
  configInicio = (await sql("select * from configuracoes where id = 1"))[0];
  questionarioInicio = Number((await sql<{ v: number }>("select max(versao) as v from questionario_versoes"))[0].v);
  AVISO_PRIVACIDADE_VERSAO = String(configInicio.aviso_versao);
  const un = await sql<{ id: ID; nome: string }>("select id, nome from unidades");
  pousada = un.find((u) => u.nome === "Pousada Cataratas")!.id;
  colonial = un.find((u) => u.nome === "Hotel Colonial Iguaçu")!.id;
  const st = await sql<{ id: ID; nome: string }>("select id, nome from setores");
  recepcao = st.find((s) => s.nome === "Recepção")!.id;
  governanca = st.find((s) => s.nome === "Governança")!.id;
});

afterAll(async () => {
  if (!banco) return;
  // Apaga tudo o que o teste criou (como dono do banco: o service_role não pode apagar denúncias nem respostas)
  const ids = (a: ID[]) => (a.length ? a : ["00000000-0000-0000-0000-000000000000"]);
  const usuarios = (await sql<{ id: ID }>("select id from usuarios_internos where email like $1", [`%-${MARCA}@teste.invalid`])).map((u) => u.id);
  const ciclos = [...criados.ciclos, ...(await sql<{ id: ID }>("select id from ciclos where titulo like $1", [`TESTE ${MARCA}%`])).map((c) => c.id)];
  const denuncias = [...criados.denuncias, ...(await sql<{ id: ID }>("select id from denuncias where descricao like $1", [`%[${MARCA}]%`])).map((d) => d.id)];
  await sql("begin");
  try {
    // Configurações: histórico do teste, versões criadas pelo teste e os valores de antes
    await sql("delete from configuracoes_historico where usuario_id = any($1)", [ids(usuarios)]);
    await sql("delete from respostas where ciclo_id = any($1)", [ids(ciclos)]);
    await sql("delete from comentarios where ciclo_id = any($1)", [ids(ciclos)]);
    await sql("delete from participacoes where ciclo_id = any($1)", [ids(ciclos)]);
    await sql("delete from ciclos where id = any($1)", [ids(ciclos)]);
    await sql("delete from questionario_versoes where versao > $1", [questionarioInicio]);
    const c = configInicio;
    await sql("update configuracoes set encarregado_nome = $1, encarregado_email = $2, guarda_cadastro_anos = $3, guarda_avaliacoes_anos = $4, prazo_retorno_dias = $5, prazo_conclusao_dias = $6, aviso_versao = $7, aviso_versao_em = $8 where id = 1",
      [c.encarregado_nome, c.encarregado_email, c.guarda_cadastro_anos, c.guarda_avaliacoes_anos, c.prazo_retorno_dias, c.prazo_conclusao_dias, c.aviso_versao, c.aviso_versao_em]);
    for (const t of ["auditoria_denuncia", "notas_denuncia", "mensagens_denuncia"]) await sql(`delete from ${t} where denuncia_id = any($1)`, [ids(denuncias)]);
    await sql("delete from denuncias where id = any($1)", [ids(denuncias)]);
    await sql("delete from vagas where titulo like $1", [`TESTE ${MARCA}%`]);
    await sql("delete from acoes where titulo like $1", [`TESTE ${MARCA}%`]);
    await sql("delete from colaboradores where nome like $1", [`TESTE ${MARCA}%`]);
    await sql("delete from lideres where nome like $1", [`TESTE ${MARCA}%`]);
    await sql("delete from sessoes where usuario_id = any($1)", [ids(usuarios)]);
    await sql("delete from usuarios_internos where id = any($1)", [ids(usuarios)]);
    const chaves = [...criados.cpfs.map((c) => hmac("cpf", c)), ...[EMAIL_RH, EMAIL_DIR].map((e) => hmac("email", e)), ...criados.protocolos.map((p) => hmac("protocolo", p))];
    await sql("delete from tentativas_login where chave = any($1)", [chaves.length ? chaves : ["-"]]);
    await sql("commit");
  } catch (e) {
    await sql("rollback");
    throw e;
  }
  const fim = await contagens();
  await banco.end();
  // Banco exatamente como estava antes do teste
  expect(fim).toEqual(inicio);
});

/* ================================================================ Banco e permissões */

describe("banco (estrutura e permissões)", () => {
  it("respostas e comentarios: sem colaborador_id e sem data/hora", async () => {
    for (const t of ["respostas", "comentarios"]) {
      const c = await sql<{ column_name: string; data_type: string }>("select column_name, data_type from information_schema.columns where table_schema = 'public' and table_name = $1", [t]);
      expect(c.length).toBeGreaterThan(0);
      expect(c.map((x) => x.column_name)).not.toContain("colaborador_id");
      expect(c.filter((x) => /date|time/.test(x.data_type))).toEqual([]);
    }
  });

  it("RLS ativado em todas as tabelas, sem policies", async () => {
    expect(await sql("select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity")).toEqual([]);
    expect(await sql("select policyname from pg_policies where schemaname = 'public'")).toEqual([]);
  });

  it("papéis anon e authenticated não leem nenhuma tabela nem executam funções", async () => {
    for (const papel of ["anon", "authenticated"]) {
      for (const t of TABELAS) {
        await sql("begin");
        await sql(`set local role ${papel}`);
        await expect(sql(`select * from public.${t} limit 1`)).rejects.toThrow(/permission denied/);
        await sql("rollback");
      }
      await sql("begin");
      await sql(`set local role ${papel}`);
      await expect(sql("select public.avaliacao_agregado(gen_random_uuid())")).rejects.toThrow(/permission denied/);
      await sql("rollback");
    }
  });

  it("API pública do Supabase sem chave de servidor: nenhuma tabela responde com dados", async () => {
    for (const t of TABELAS) {
      // Sem chave
      const semChave = await fetch(`${URL_SUPABASE}/rest/v1/${t}?select=*&limit=1`);
      expect(semChave.ok).toBe(false);
      // Com a chave anon/publishable (quando estiver no .env.local)
      if (CHAVE_ANON) {
        const r = await fetch(`${URL_SUPABASE}/rest/v1/${t}?select=*&limit=1`, { headers: { apikey: CHAVE_ANON, Authorization: `Bearer ${CHAVE_ANON}` } });
        expect(r.ok, `anon leu ${t}`).toBe(false);
      }
    }
  });

  it("nem o servidor (service_role) lê respostas, comentários ou tentativas direto", async () => {
    for (const t of ["respostas", "comentarios", "tentativas_login"]) {
      const r = await db().from(t).select("*").limit(1);
      expect(r.error?.message ?? "").toMatch(/permission denied/);
    }
    const apagar = await db().from("denuncias").delete().eq("id", "00000000-0000-0000-0000-000000000000");
    expect(apagar.error?.message ?? "").toMatch(/permission denied/);
  });
});

/* ================================================================ Rota */

describe("rota /api/jobs", () => {
  it("recusa outra origem, corpo que não é JSON e métodos desconhecidos (inclusive restaurarDemo)", async () => {
    const pedir = (metodo: string, h: Record<string, string>) => tratarPedido(new Request(`${ORIGEM}/api/jobs/${metodo}`, { method: "POST", headers: h, body: "[]" }), metodo);
    expect((await pedir("listarUnidades", { origin: "https://outro.site", host: "teste.meritum.local", "content-type": "application/json" })).status).toBe(403);
    expect((await pedir("listarUnidades", { host: "teste.meritum.local", "content-type": "application/json" })).status).toBe(403);
    expect((await pedir("listarUnidades", { origin: ORIGEM, host: "teste.meritum.local", "sec-fetch-site": "cross-site", "content-type": "application/json" })).status).toBe(403);
    expect((await pedir("listarUnidades", { origin: ORIGEM, host: "teste.meritum.local", "content-type": "text/plain" })).status).toBe(415);
    expect((await pedir("restaurarDemo", { origin: ORIGEM, host: "teste.meritum.local", "content-type": "application/json" })).status).toBe(404);
    const ok = await pedir("listarUnidades", { origin: ORIGEM, host: "teste.meritum.local", "content-type": "application/json" });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");
  });

  it("sem sessão, nada de dados internos", async () => {
    const { repo } = navegador();
    expect(await repo.listarColaboradores()).toEqual([]);
    expect(await repo.listarDenuncias()).toEqual([]);
    expect(await repo.listarLideres()).toEqual([]);
    expect((await repo.criarCiclo({ titulo: "x", inicio: "2027-01-01", fim: "2027-01-02", unidadeIds: [pousada] })).ok).toBe(false);
    expect((await repo.listarUnidades()).length).toBeGreaterThanOrEqual(2);
  });
});

/* ================================================================ Fluxo completo */

describe("fluxo completo com o Supabase", () => {
  it("criar admin pelo script: senha temporária, troca obrigatória no primeiro acesso, sessão em cookie seguro", async () => {
    const temp = await criarAdmin(`TESTE ${MARCA} RH`, EMAIL_RH, "rh");
    const tempDir = await criarAdmin(`TESTE ${MARCA} Diretoria`, EMAIL_DIR, "diretoria");
    criados.emails.push(EMAIL_RH, EMAIL_DIR);
    const n = navegador();
    expect(await n.repo.loginInterno(EMAIL_RH, temp)).toEqual({ trocarSenha: true });
    expect(await n.repo.sessaoInterna()).toBeNull();
    expect(await n.repo.trocarSenhaInterna!(EMAIL_RH, temp, "curta")).toBeNull();
    const s = await n.repo.trocarSenhaInterna!(EMAIL_RH, temp, "senha-nova-rh-123");
    expect(s?.papel).toBe("rh");
    // Cookie: httpOnly, Secure, SameSite=Strict, 8 horas; no banco, só o hash do token
    const cookie = n.ultimosCookies.find((c) => c.startsWith("mn_jobs_interno="))!;
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Max-Age=28800/);
    const token = n.jar.get("mn_jobs_interno")!;
    expect(await sql("select 1 from sessoes where token_hash = $1", [token])).toEqual([]);
    expect((await sql("select 1 from usuarios_internos where email = $1 and senha_hash like '$argon2id$%' and not troca_senha", [EMAIL_RH])).length).toBe(1);
    // A senha temporária não vale mais
    expect(await navegador().repo.loginInterno(EMAIL_RH, temp)).toBeNull();
    rh = n.repo;

    const d = navegador();
    await d.repo.trocarSenhaInterna!(EMAIL_DIR, tempDir, "senha-nova-dir-123");
    diretoria = d.repo;
    expect((await diretoria.sessaoInterna())?.papel).toBe("diretoria");

    // Sair apaga a sessão do banco
    const extra = navegador();
    await extra.repo.loginInterno(EMAIL_RH, "senha-nova-rh-123");
    const tokenExtra = extra.jar.get("mn_jobs_interno")!;
    await extra.repo.sairInterno();
    expect(await extra.repo.sessaoInterna()).toBeNull();
    expect(await db().from("sessoes").select("id").eq("token_hash", (await import("./seguranca")).hashToken(tokenExtra)).then((r) => r.data)).toEqual([]);
  });

  it("RH cadastra líderes e colaboradores; a Diretoria não", async () => {
    expect((await diretoria.salvarLider({ nome: `TESTE ${MARCA} L`, unidadeId: pousada, setorId: recepcao, cargo: "x" })).ok).toBe(false);
    const l1 = await rh.salvarLider({ nome: `TESTE ${MARCA} Líder 1`, unidadeId: pousada, setorId: recepcao, cargo: "Supervisor" });
    const l2 = await rh.salvarLider({ nome: `TESTE ${MARCA} Líder 2`, unidadeId: pousada, setorId: governanca, cargo: "Governanta" });
    if (!l1.ok || !l2.ok) throw new Error("líder");
    lider1 = l1.valor.id;
    lider2 = l2.valor.id;
    criados.lideres.push(lider1, lider2);
    expect((await diretoria.listarLideres()).some((l) => l.id === lider1)).toBe(true);

    const dados = (i: number, lider: ID) => ({ nome: `TESTE ${MARCA} Colaborador ${i}`, cpf: cpfTeste(), unidadeId: pousada, setorId: lider === lider1 ? recepcao : governanca, cargo: "Recepcionista", liderId: lider, ativo: true, dataAdmissao: `2024-0${(i % 9) + 1}-10` });
    expect((await diretoria.salvarColaborador(dados(99, lider1))).ok).toBe(false);
    for (let i = 0; i < 6; i++) {
      const d = dados(i, i < 5 ? lider1 : lider2);
      const r = await rh.salvarColaborador(d);
      if (!r.ok) throw new Error(r.erro);
      expect(r.valor.senhaDefinida).toBe(false);
      criados.colaboradores.push(r.valor.id);
      criados.cpfs.push(d.cpf);
      equipe.push({ id: r.valor.id, cpf: d.cpf, admissao: d.dataAdmissao, repo: navegador().repo });
    }
    const dup = await rh.salvarColaborador({ ...dados(7, lider1), cpf: equipe[0].cpf });
    expect(dup).toEqual({ ok: false, erro: "Já existe um colaborador com este CPF." });
  });

  it("primeiro acesso: confere a admissão, exige a ciência do Aviso de Privacidade, cria a senha (argon2id) e entra", async () => {
    const c = equipe[0];
    expect(await c.repo.loginColaborador(c.cpf, "qualquer-coisa")).toEqual({ ok: false, motivo: "primeiro_acesso" });
    expect(await c.repo.definirSenha(c.cpf, "1999-01-01", "senha-colab-1", AVISO_PRIVACIDADE_VERSAO)).toEqual({ ok: false });
    // Sem a ciência (ou com outra versão do aviso), não cria a senha
    expect(await c.repo.definirSenha(c.cpf, c.admissao, "senha-colab-1", "")).toEqual({ ok: false });
    expect(await c.repo.definirSenha(c.cpf, c.admissao, "senha-colab-1", "0.9")).toEqual({ ok: false });
    expect((await sql<{ s: string | null }>("select senha_hash as s from colaboradores where id = $1", [c.id]))[0].s).toBeNull();
    const r = await c.repo.definirSenha(c.cpf, c.admissao, "senha-colab-1", AVISO_PRIVACIDADE_VERSAO);
    expect(r.ok).toBe(true);
    expect((await c.repo.meuPerfil())?.unidade).toBe("Pousada Cataratas");
    for (const o of equipe.slice(1)) expect((await o.repo.definirSenha(o.cpf, o.admissao, "senha-colab-x", AVISO_PRIVACIDADE_VERSAO)).ok).toBe(true);
    const h = await sql<{ senha_hash: string; v: string; em: string }>("select senha_hash, aviso_privacidade_versao as v, aviso_privacidade_ciencia_em::text as em from colaboradores where id = $1", [c.id]);
    expect(h[0].senha_hash.startsWith("$argon2id$")).toBe(true);
    expect(h[0].v).toBe(AVISO_PRIVACIDADE_VERSAO);
    expect(h[0].em).toBe(hojeBrasil());
  });

  it("bloqueio: 5 erros seguidos no mesmo CPF bloqueiam (nem a senha certa entra)", async () => {
    const c = equipe[5];
    const n = navegador().repo;
    for (let i = 0; i < 5; i++) expect(await n.loginColaborador(c.cpf, "senha-errada")).toEqual({ ok: false, motivo: "invalido" });
    expect(await n.loginColaborador(c.cpf, "senha-colab-x")).toEqual({ ok: false, motivo: "invalido" });
    const t = await sql<{ bloqueado_ate: Date }>("select bloqueado_ate from tentativas_login where chave = $1", [hmac("cpf", c.cpf)]);
    expect(t[0].bloqueado_ate.getTime()).toBeGreaterThan(Date.now() + 14 * 60_000);
    // A chave guardada não é o CPF
    expect(await sql("select 1 from tentativas_login where chave like $1", [`%${c.cpf}%`])).toEqual([]);
    // (libera para o resto do teste)
    await sql("delete from tentativas_login where chave = $1", [hmac("cpf", c.cpf)]);
    expect((await n.loginColaborador(c.cpf, "senha-colab-x")).ok).toBe(true);
  });

  it("bloqueio também vale para e-mail interno", async () => {
    const n = navegador().repo;
    for (let i = 0; i < 5; i++) expect(await n.loginInterno(EMAIL_DIR, "errada")).toBeNull();
    expect(await n.loginInterno(EMAIL_DIR, "senha-nova-dir-123")).toBeNull();
    await sql("delete from tentativas_login where chave = $1", [hmac("email", EMAIL_DIR)]);
  });

  it("RH redefine a senha: temporária, troca obrigatória, sessões antigas caem", async () => {
    const c = equipe[4];
    expect((await diretoria.redefinirSenhaColaborador!(c.id)).ok).toBe(false);
    expect(await c.repo.sessaoColaborador()).not.toBeNull();
    const r = await rh.redefinirSenhaColaborador!(c.id);
    if (!r.ok) throw new Error(r.erro);
    expect(await c.repo.sessaoColaborador()).toBeNull();
    expect(await c.repo.loginColaborador(c.cpf, "senha-colab-x")).toEqual({ ok: false, motivo: "invalido" });
    expect(await c.repo.loginColaborador(c.cpf, r.valor.senhaTemporaria)).toEqual({ ok: false, motivo: "trocar_senha", avisoPendente: false });
    expect(await c.repo.sessaoColaborador()).toBeNull();
    expect((await c.repo.trocarSenhaColaborador!(c.cpf, r.valor.senhaTemporaria, "senha-colab-nova")).ok).toBe(true);
    expect(await c.repo.sessaoColaborador()).not.toBeNull();
  });
});

describe("Canal de Ética com o Supabase", () => {
  const texto = (s: string) => `${s} [${MARCA}] Descrição de teste com mais de trinta caracteres para valer.`;
  let somenteDiretoria: { id: ID; protocolo: string; senha: string };
  let somenteRh: { id: ID; protocolo: string; senha: string };

  const registrar = async (repo: JobsRepo, destino: "diretoria" | "rh" | "rh_diretoria", identificacao: "anonima" | "identificada" = "anonima") => {
    const r = await repo.criarDenuncia({ categoria: "assedio_moral", unidadeId: pousada, setorId: recepcao, quando: { data: null, frequente: true }, descricao: texto(destino), envolvidos: "", testemunhas: "", identificacao, destino });
    criados.protocolos.push(r.protocolo);
    const id = (await sql<{ id: ID }>("select id from denuncias where protocolo = $1", [r.protocolo]))[0].id;
    criados.denuncias.push(id);
    return { id, ...r };
  };

  it("denúncia anônima (mesmo com o colaborador logado): nenhum dado de quem enviou, só a data; senha só como hash", async () => {
    somenteDiretoria = await registrar(equipe[0].repo, "diretoria");
    somenteRh = await registrar(navegador().repo, "rh");
    const [d] = await sql<Record<string, unknown>>("select * from denuncias where id = $1", [somenteDiretoria.id]);
    expect(d.colaborador_id).toBeNull();
    expect(d.identificacao).toBe("anonima");
    expect(d.criada_em).toBeInstanceOf(Date);
    expect(String(d.senha_hash).startsWith("$argon2id$")).toBe(true);
    expect(JSON.stringify(d)).not.toContain(somenteDiretoria.senha);
    const tipos = await sql<{ data_type: string }>("select data_type from information_schema.columns where table_schema = 'public' and table_name = 'denuncias'");
    expect(tipos.filter((t) => /time/.test(t.data_type))).toEqual([]);
  });

  it("acompanhamento por protocolo + senha; resposta do denunciante", async () => {
    const n = navegador().repo;
    const a = await n.acompanharDenuncia(somenteDiretoria.protocolo.toLowerCase(), ` ${somenteDiretoria.senha} `);
    expect(a?.status).toBe("recebida");
    expect(await n.acompanharDenuncia(somenteDiretoria.protocolo, "ERRADA00")).toBeNull();
    expect(await n.responderComoDenunciante(somenteDiretoria.protocolo, somenteDiretoria.senha, "Mais um detalhe.")).toBe(true);
    expect((await n.acompanharDenuncia(somenteDiretoria.protocolo, somenteDiretoria.senha))?.mensagens.map((m) => m.texto)).toEqual(["Mais um detalhe."]);
    await sql("delete from tentativas_login where chave = $1", [hmac("protocolo", somenteDiretoria.protocolo)]);
  });

  it("RH não vê 'Somente Diretoria'; Diretoria não vê 'Somente RH'", async () => {
    const doRh = (await rh.listarDenuncias()).map((d) => d.id);
    const daDir = (await diretoria.listarDenuncias()).map((d) => d.id);
    expect(doRh).toContain(somenteRh.id);
    expect(doRh).not.toContain(somenteDiretoria.id);
    expect(daDir).toContain(somenteDiretoria.id);
    expect(daDir).not.toContain(somenteRh.id);
    expect(await rh.abrirDenuncia(somenteDiretoria.id)).toBeNull();
    expect(await diretoria.abrirDenuncia(somenteRh.id)).toBeNull();
    expect((await rh.mudarStatus(somenteDiretoria.id, "em_analise", "x")).ok).toBe(false);
    expect((await rh.enviarMensagemComissao(somenteDiretoria.id, "x")).ok).toBe(false);
    expect((await diretoria.adicionarNotaInterna(somenteRh.id, "x")).ok).toBe(false);
    // O banco também confere (mesmo que o servidor errasse)
    const idRh = (await sql<{ id: ID }>("select id from usuarios_internos where email = $1", [EMAIL_RH]))[0].id;
    expect((await db().rpc("denuncia_mudar_status", { p_denuncia: somenteDiretoria.id, p_usuario: idRh, p_de: "recebida", p_para: "em_analise", p_resposta_final: null, p_detalhe: "x" })).data).toBe(false);
    expect(Object.values((await rh.resumo()).denunciasPorStatus).reduce((a, b) => a + b, 0)).toBe(doRh.length);
  });

  it("comissão: abrir, mudar status, mensagem e nota entram na auditoria; denunciante vê a mensagem, nunca a nota", async () => {
    const det = await diretoria.abrirDenuncia(somenteDiretoria.id);
    expect(det?.auditoria.map((a) => a.acao)).toEqual(["abriu"]);
    const m = await diretoria.mudarStatus(somenteDiretoria.id, "em_analise", "Recebida e em análise.");
    if (!m.ok) throw new Error(m.erro);
    await diretoria.enviarMensagemComissao(somenteDiretoria.id, "Estamos analisando.");
    const nota = await diretoria.adicionarNotaInterna(somenteDiretoria.id, "Nota só da comissão.");
    if (!nota.ok) throw new Error(nota.erro);
    expect(nota.valor.auditoria.map((a) => a.acao)).toEqual(["abriu", "status", "mensagem", "nota"]);
    expect(nota.valor.primeiroRetornoEm).not.toBeNull();
    const pub = await navegador().repo.acompanharDenuncia(somenteDiretoria.protocolo, somenteDiretoria.senha);
    expect(pub?.mensagens.map((x) => x.texto)).toEqual(["Mais um detalhe.", "Estamos analisando."]);
    expect(JSON.stringify(pub)).not.toContain("Nota só da comissão");
    const fim = await diretoria.mudarStatus(somenteDiretoria.id, "concluida", "Apurado.", "Resposta final ao denunciante.");
    expect(fim.ok).toBe(true);
    expect((await navegador().repo.acompanharDenuncia(somenteDiretoria.protocolo, somenteDiretoria.senha))?.respostaFinal).toBe("Resposta final ao denunciante.");
    expect(await navegador().repo.responderComoDenunciante(somenteDiretoria.protocolo, somenteDiretoria.senha, "depois de concluída")).toBe(false);
  });

  it("bloqueio do acompanhamento: 5 senhas erradas no mesmo protocolo", async () => {
    const n = navegador().repo;
    for (let i = 0; i < 5; i++) expect(await n.acompanharDenuncia(somenteRh.protocolo, "ERRADA00")).toBeNull();
    expect(await n.acompanharDenuncia(somenteRh.protocolo, somenteRh.senha)).toBeNull();
  });

  it("identificada: o colaborador vem da sessão; aparece em 'minhas denúncias'", async () => {
    await expect(navegador().repo.criarDenuncia({ categoria: "outro", unidadeId: null, setorId: null, quando: { data: null, frequente: true }, descricao: texto("x"), envolvidos: "", testemunhas: "", identificacao: "identificada", destino: "rh" })).rejects.toThrow(/entre com seu CPF/);
    const r = await registrar(equipe[1].repo, "rh_diretoria", "identificada");
    expect((await sql<{ colaborador_id: ID }>("select colaborador_id from denuncias where id = $1", [r.id]))[0].colaborador_id).toBe(equipe[1].id);
    expect((await equipe[1].repo.minhasDenuncias()).map((d) => d.protocolo)).toContain(r.protocolo);
    expect((await equipe[2].repo.minhasDenuncias()).map((d) => d.protocolo)).not.toContain(r.protocolo);
    expect((await rh.abrirDenuncia(r.id))?.colaborador?.nome).toBe(`TESTE ${MARCA} Colaborador 1`);
  });
});

describe("avaliação com o Supabase (5 respostas de teste)", () => {
  let cicloId: ID;

  it("só o RH cria e abre ciclo; a Diretoria não", async () => {
    const dados = { titulo: `TESTE ${MARCA} Avaliação`, inicio: "2026-01-01", fim: "2026-12-31", unidadeIds: [pousada] };
    expect((await diretoria.criarCiclo(dados)).ok).toBe(false);
    const c = await rh.criarCiclo(dados);
    if (!c.ok) throw new Error(c.erro);
    cicloId = c.valor.id;
    criados.ciclos.push(cicloId);
    expect((await diretoria.abrirCiclo(cicloId)).ok).toBe(false);
    const aberto = await rh.abrirCiclo(cicloId);
    // Se já houver outro ciclo aberto no banco (real), o teste não mexe nele
    if (!aberto.ok) throw new Error(`Não foi possível abrir o ciclo de teste: ${aberto.erro}`);
  });

  it("exige todas as perguntas; grava; não deixa responder duas vezes", async () => {
    const c = equipe[0];
    const minha = await c.repo.minhaAvaliacao();
    expect(minha?.ciclo.id).toBe(cicloId);
    expect(minha?.respondidaEm).toBeNull();
    expect((await c.repo.responderAvaliacao(cicloId, { carga_1: 4 }, "")).ok).toBe(false);
    expect((await c.repo.responderAvaliacao(cicloId, todasCom(4), `Comentário 0 ${MARCA}`)).ok).toBe(true);
    expect((await c.repo.minhaAvaliacao())?.respondidaEm).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(await c.repo.responderAvaliacao(cicloId, todasCom(4), "")).toEqual({ ok: false, erro: "Você já respondeu esta avaliação." });
  });

  it("com menos de 5 respondentes: oculto, sem número; com 5: resultado agregado", async () => {
    for (let i = 1; i < 4; i++) expect((await equipe[i].repo.responderAvaliacao(cicloId, todasCom(i === 1 ? 2 : 5), i === 1 ? `Comentário 1 ${MARCA}` : "")).ok).toBe(true);
    expect(await rh.resultados({ cicloId })).toEqual({ oculto: true });
    expect(await diretoria.resultados({ cicloId, liderId: lider1 })).toEqual({ oculto: true });
    // A função do banco não devolve nada com menos de 5
    expect((await db().rpc("avaliacao_agregado", { p_ciclo: cicloId })).data).toBeNull();
    expect((await db().rpc("avaliacao_comentarios", { p_ciclo: cicloId })).data).toEqual([]);

    expect((await equipe[4].repo.responderAvaliacao(cicloId, todasCom(3), "")).ok).toBe(true);
    const r = await rh.resultados({ cicloId });
    if (r.oculto) throw new Error("deveria aparecer");
    expect(r.respondentes).toBe(5);
    expect(r.dimensoes.length).toBeGreaterThan(0);
    expect(r.comentarios.sort()).toEqual([`Comentário 0 ${MARCA}`, `Comentário 1 ${MARCA}`]);
    expect((await diretoria.resultados({ cicloId, liderId: lider1 })).oculto).toBe(false);

    // Líder 2 com 1 resposta: oculto, e a liderança avisa que há ocultos
    expect((await equipe[5].repo.responderAvaliacao(cicloId, todasCom(1), "")).ok).toBe(true);
    expect(await rh.resultados({ cicloId, liderId: lider2 })).toEqual({ oculto: true });
    expect((await db().rpc("avaliacao_agregado", { p_ciclo: cicloId, p_lider: lider2 })).data).toBeNull();
    const lid = await rh.resultadosLideranca(cicloId);
    expect(lid.haOcultos).toBe(true);
    expect(lid.linhas.map((l) => l.lider)).toEqual([`TESTE ${MARCA} Líder 1`]);

    // Participação só por unidade
    const p = await rh.participacao(cicloId);
    expect(p.porUnidade.map((u) => u.unidade)).toEqual(["Pousada Cataratas"]);
    expect(p.porUnidade[0].respondentes).toBeGreaterThanOrEqual(6);
    const rel = await rh.relatorioPorUnidade(cicloId);
    expect(rel.find((x) => x.unidade === "Pousada Cataratas")?.oculto).toBe(false);
    expect(rel.find((x) => x.unidade === "Hotel Colonial Iguaçu")?.oculto).toBe(true);
  });

  it("respostas gravadas sem colaborador e sem data; participações com a data", async () => {
    const n = await sql<{ n: string }>("select count(*) as n from respostas where ciclo_id = $1", [cicloId]);
    expect(Number(n[0].n)).toBe(6 * PERGUNTAS.length);
    const parts = await sql<{ colaborador_id: ID }>("select colaborador_id from participacoes where ciclo_id = $1", [cicloId]);
    expect(parts.map((x) => x.colaborador_id).sort()).toEqual(equipe.map((e) => e.id).sort());
  });

  it("encerrar: só o RH", async () => {
    expect((await diretoria.encerrarCiclo(cicloId)).ok).toBe(false);
    expect((await rh.encerrarCiclo(cicloId)).ok).toBe(true);
    expect(await equipe[0].repo.minhaAvaliacao()).toBeNull();
    expect((await rh.listarCiclos()).find((c) => c.id === cicloId)?.status).toBe("encerrado");
    void colonial;
  });
});

describe("vagas e ações com o Supabase", () => {
  it("a Diretoria não cria vaga; o RH cria, publica e encerra (a página passa a dizer encerrada)", async () => {
    const nova = { titulo: `TESTE ${MARCA} Cozinheira`, unidadeId: pousada, setorId: recepcao, contrato: "CLT" as const, jornada: "Escala 6x1", descricao: "Preparo do café da manhã.", requisitos: ["Experiência"], beneficios: [], email: "rh@meritumhoteis.com.br" };
    expect((await diretoria.salvarVaga(nova)).ok).toBe(false);
    const criada = await rh.salvarVaga(nova);
    if (!criada.ok) throw new Error(criada.erro);
    criados.vagas.push(criada.valor.id);
    expect(criada.valor.status).toBe("rascunho");
    expect(criada.valor.slug).toBe(`teste-${MARCA}-cozinheira-pousada-cataratas`);
    const pub = navegador().repo;
    expect(await pub.vagaPorSlug(criada.valor.slug)).toBeNull();
    expect((await rh.publicarVaga(criada.valor.id)).ok).toBe(true);
    expect((await pub.vagasPublicadas()).some((v) => v.slug === criada.valor.slug)).toBe(true);
    expect((await rh.encerrarVaga(criada.valor.id)).ok).toBe(true);
    expect((await pub.vagaPorSlug(criada.valor.slug))?.status).toBe("encerrada");
    expect((await pub.vagasPublicadas()).some((v) => v.slug === criada.valor.slug)).toBe(false);
  });

  it("ações: só o RH cadastra; as publicadas aparecem na página pública", async () => {
    const a = { titulo: `TESTE ${MARCA} Ação`, dimensaoId: "carga", unidadeId: pousada, responsavel: "RH", prazo: "2027-01-31", status: "planejada" as const, publicada: true };
    expect((await diretoria.salvarAcao(a)).ok).toBe(false);
    const r = await rh.salvarAcao(a);
    if (!r.ok) throw new Error(r.erro);
    criados.acoes.push(r.valor.id);
    expect((await navegador().repo.acoesPublicadas()).find((x) => x.id === r.valor.id)).toEqual({ id: r.valor.id, titulo: a.titulo, dimensao: "Carga de trabalho", status: "planejada" });
  });
});

describe("configurações com o Supabase", () => {
  const privacidade = { encarregadoNome: `TESTE ${MARCA} Encarregado`, encarregadoEmail: `enc-${MARCA}@teste.invalid`, guardaCadastroAnos: 6, guardaAvaliacoesAnos: 5 };

  it("valores iniciais públicos; a Diretoria vê, mas não altera", async () => {
    const pub = await navegador().repo.configuracoesPublicas();
    expect(pub.avisoVersao).toBe(AVISO_PRIVACIDADE_VERSAO);
    expect(pub).toMatchObject({ encarregadoNome: configInicio.encarregado_nome, prazoRetornoDias: configInicio.prazo_retorno_dias });
    expect(await navegador().repo.configuracoes()).toBeNull();
    expect((await diretoria.configuracoes())?.questionario.versao).toBe(questionarioInicio);
    expect((await diretoria.salvarPrivacidade(privacidade)).ok).toBe(false);
    expect((await diretoria.salvarPrazosCanal({ prazoRetornoDias: 5, prazoConclusaoDias: 20 })).ok).toBe(false);
    expect((await diretoria.salvarQuestionario(QUESTIONARIO_INICIAL.map((d) => ({ id: d.id, perguntas: d.perguntas.map((x) => ({ id: x.id, texto: x.texto, negativa: !!x.negativa, ativa: true })) })))).ok).toBe(false);
    // O servidor não escreve direto nas tabelas (só pelas funções, com o histórico)
    expect((await db().from("configuracoes").update({ prazo_retorno_dias: 1 }).eq("id", 1)).error).not.toBeNull();
    void CONFIG_INICIAL;
  });

  it("privacidade: sobe a versão do aviso, histórico com quem e o que mudou, nova ciência no próximo acesso", async () => {
    const r = await rh.salvarPrivacidade(privacidade);
    if (!r.ok) throw new Error(r.erro);
    const [maior, menor] = AVISO_PRIVACIDADE_VERSAO.split(".").map(Number);
    const nova = `${maior}.${menor + 1}`;
    expect(r.valor.avisoVersao).toBe(nova);
    expect(r.valor.avisoVersaoEm).toBe(hojeBrasil());
    const h = (await rh.configuracoes())!.historico[0];
    expect(h).toMatchObject({ secao: "privacidade", usuarioNome: `TESTE ${MARCA} RH` });
    expect(h.mudancas.at(-1)).toEqual({ campo: "Versão do Aviso de Privacidade", de: AVISO_PRIVACIDADE_VERSAO, para: nova });

    const c = equipe[0];
    await c.repo.sairColaborador();
    expect(await c.repo.loginColaborador(c.cpf, "senha-colab-1")).toEqual({ ok: false, motivo: "aviso_privacidade", versao: nova });
    expect(await c.repo.loginColaborador(c.cpf, "senha-colab-1", AVISO_PRIVACIDADE_VERSAO)).toEqual({ ok: false, motivo: "aviso_privacidade", versao: nova });
    expect(await c.repo.sessaoColaborador()).toBeNull();
    expect((await c.repo.loginColaborador(c.cpf, "senha-colab-1", nova)).ok).toBe(true);
    const g = await sql<{ v: string; em: string }>("select aviso_privacidade_versao as v, aviso_privacidade_ciencia_em::text as em from colaboradores where id = $1", [c.id]);
    expect(g[0]).toEqual({ v: nova, em: hojeBrasil() });
    AVISO_PRIVACIDADE_VERSAO = nova;
  });

  it("Canal de Ética: os prazos novos valem nas denúncias", async () => {
    expect((await rh.salvarPrazosCanal({ prazoRetornoDias: 10, prazoConclusaoDias: 5 })).ok).toBe(false);
    const r = await rh.salvarPrazosCanal({ prazoRetornoDias: 2, prazoConclusaoDias: 3 });
    if (!r.ok) throw new Error(r.erro);
    const lista = await rh.listarDenuncias();
    const minha = lista.find((d) => criados.denuncias.includes(d.id))!;
    const mais = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
    expect([minha.prazos.retornoAte, minha.prazos.conclusaoAte]).toEqual([mais(minha.criadaEm, 2), mais(minha.criadaEm, 3)]);
    expect((await rh.configuracoes())!.historico[0].secao).toBe("canal");
  });

  it("questionário: bloqueado com ciclo aberto; nova versão vale só para os ciclos seguintes", async () => {
    const atual = (await rh.configuracoes())!.questionario;
    const edicao = atual.dimensoes.map((d) => ({ id: d.id, perguntas: d.perguntas.map((p) => ({ id: p.id as string | null, texto: p.texto, negativa: !!p.negativa, ativa: p.ativa !== false })) }));
    edicao[0].perguntas.push({ id: null, texto: `TESTE ${MARCA} Pergunta nova`, negativa: true, ativa: true });

    // O ciclo de teste (já encerrado) tem resultado: guardado para comparar depois
    const cicloTeste = criados.ciclos[0];
    const antes = await rh.resultados({ cicloId: cicloTeste });

    const novo = await rh.criarCiclo({ titulo: `TESTE ${MARCA} Ciclo 2`, inicio: "2027-01-01", fim: "2027-12-31", unidadeIds: [pousada] });
    if (!novo.ok) throw new Error(novo.erro);
    criados.ciclos.push(novo.valor.id);
    expect((await rh.abrirCiclo(novo.valor.id)).ok).toBe(true);
    expect((await rh.configuracoes())!.cicloAberto).toBe(`TESTE ${MARCA} Ciclo 2`);
    expect((await rh.salvarQuestionario(edicao)).ok).toBe(false);
    // Nem chamando a função do banco direto: ciclo aberto
    expect((await db().rpc("questionario_salvar", { p_usuario: (await sql<{ id: ID }>("select id from usuarios_internos where email = $1", [EMAIL_RH]))[0].id, p_dimensoes: atual.dimensoes, p_mudancas: [{ campo: "x", de: null, para: "y" }], p_versao_atual: atual.versao })).error?.message).toBe("ciclo_aberto");
    expect((await rh.encerrarCiclo(novo.valor.id)).ok).toBe(true);

    const r = await rh.salvarQuestionario(edicao);
    if (!r.ok) throw new Error(r.erro);
    expect(r.valor.versao).toBe(atual.versao + 1);
    const idNovo = r.valor.dimensoes[0].perguntas.at(-1)!.id;
    expect(idNovo).toMatch(new RegExp(`^${edicao[0].id}_\\d+$`));
    expect((await rh.configuracoes())!.historico[0].mudancas.at(-1)).toEqual({ campo: "Versão do questionário", de: String(atual.versao), para: String(r.valor.versao) });

    // Ciclos anteriores: mesma versão e mesmo resultado
    const ciclos = await rh.listarCiclos();
    expect(ciclos.find((c) => c.id === cicloTeste)?.questionarioVersao).toBe(atual.versao);
    expect(await rh.resultados({ cicloId: cicloTeste })).toEqual({ ...antes, comentarios: expect.any(Array) });

    // Ciclo seguinte: versão nova, com a pergunta nova obrigatória
    const terceiro = await rh.criarCiclo({ titulo: `TESTE ${MARCA} Ciclo 3`, inicio: "2028-01-01", fim: "2028-12-31", unidadeIds: [pousada] });
    if (!terceiro.ok) throw new Error(terceiro.erro);
    criados.ciclos.push(terceiro.valor.id);
    const aberto = await rh.abrirCiclo(terceiro.valor.id);
    expect(aberto.ok && aberto.valor.questionarioVersao).toBe(r.valor.versao);
    const c = equipe[0];
    const minha = (await c.repo.minhaAvaliacao())!;
    const ids = minha.dimensoes.flatMap((d) => d.perguntas.map((p) => p.id));
    expect(ids).toContain(idNovo);
    expect((await c.repo.responderAvaliacao(minha.ciclo.id, todasCom(4), "")).ok).toBe(false);
    expect((await c.repo.responderAvaliacao(minha.ciclo.id, Object.fromEntries(ids.map((id) => [id, 4])), "")).ok).toBe(true);
    expect((await rh.encerrarCiclo(terceiro.valor.id)).ok).toBe(true);
  });
});
