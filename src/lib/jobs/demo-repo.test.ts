import { beforeEach, describe, expect, it } from "vitest";
import { demoRepo } from "./demo-repo";
import { DEMO_ACESSOS } from "./demo-seed";
import { hoje } from "./denuncia-regras";
import { AVISO_PRIVACIDADE_VERSAO } from "./privacidade";
import { PERGUNTAS } from "./questionario";

/** localStorage e sessionStorage em memória (os testes rodam fora do navegador) */
class Memoria {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  get length() { return this.m.size; }
}

const todasCom = (v: number) => Object.fromEntries(PERGUNTAS.map((p) => [p.id, v]));

beforeEach(() => {
  Object.assign(globalThis, { localStorage: new Memoria(), sessionStorage: new Memoria() });
});

describe("avaliação do colaborador (regras no repositório)", () => {
  it("grava a participação e as respostas sem colaboradorId, e não deixa responder duas vezes", async () => {
    const login = await demoRepo.loginColaborador(DEMO_ACESSOS.cpf, DEMO_ACESSOS.senha);
    expect(login.ok).toBe(true);
    const minha = await demoRepo.minhaAvaliacao();
    expect(minha?.respondidaEm).toBeNull();

    const primeira = await demoRepo.responderAvaliacao(minha!.ciclo.id, todasCom(4), "Comentário de teste");
    expect(primeira.ok).toBe(true);
    // Respostas e comentários: sem colaboradorId e sem data (só a participação tem data)
    const respostas = JSON.parse(localStorage.getItem("mn_jobs_demo_respostas")!) as Record<string, unknown>[];
    expect(respostas.length).toBeGreaterThan(0);
    expect(respostas.every((r) => !("colaboradorId" in r) && !("data" in r))).toBe(true);
    const participacoes = JSON.parse(localStorage.getItem("mn_jobs_demo_participacoes")!) as { colaboradorId: string; data: string }[];
    expect(participacoes.find((p) => p.colaboradorId === "cb_01")?.data).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const comentarios = JSON.parse(localStorage.getItem("mn_jobs_demo_comentarios")!) as Record<string, unknown>[];
    expect(comentarios.every((c) => !("colaboradorId" in c) && !("data" in c))).toBe(true);

    const segunda = await demoRepo.responderAvaliacao(minha!.ciclo.id, todasCom(4), "");
    expect(segunda).toEqual({ ok: false, erro: "Você já respondeu esta avaliação." });
  });

  it("exige todas as perguntas respondidas", async () => {
    await demoRepo.loginColaborador(DEMO_ACESSOS.cpf, DEMO_ACESSOS.senha);
    const minha = await demoRepo.minhaAvaliacao();
    const r = await demoRepo.responderAvaliacao(minha!.ciclo.id, { carga_1: 4 }, "");
    expect(r.ok).toBe(false);
  });
});

describe("primeiro acesso", () => {
  it("exige a ciência da versão atual do Aviso de Privacidade e grava a versão e a data", async () => {
    const { cpfPrimeiroAcesso: cpf, admissaoPrimeiroAcesso: admissao } = DEMO_ACESSOS;
    expect(await demoRepo.loginColaborador(cpf, "qualquer")).toEqual({ ok: false, motivo: "primeiro_acesso" });
    expect(await demoRepo.definirSenha(cpf, admissao, "senha-nova-1", "")).toEqual({ ok: false });
    expect(await demoRepo.definirSenha(cpf, admissao, "senha-nova-1", "0.9")).toEqual({ ok: false });
    expect(await demoRepo.loginColaborador(cpf, "senha-nova-1")).toEqual({ ok: false, motivo: "primeiro_acesso" });
    const r = await demoRepo.definirSenha(cpf, admissao, "senha-nova-1", AVISO_PRIVACIDADE_VERSAO);
    expect(r.ok).toBe(true);
    const avisos = JSON.parse(localStorage.getItem("mn_jobs_demo_avisos_privacidade")!) as Record<string, { versao: string; cienciaEm: string }>;
    expect(Object.values(avisos)).toEqual([{ versao: AVISO_PRIVACIDADE_VERSAO, cienciaEm: hoje() }]);
  });
});

describe("painel interno", () => {
  it("a Diretoria não cria ciclo; o RH cria", async () => {
    await demoRepo.loginInterno(DEMO_ACESSOS.diretoria, DEMO_ACESSOS.senha);
    const dados = { titulo: "Teste", inicio: "2027-01-01", fim: "2027-01-31", unidadeIds: ["un_colonial"] };
    expect((await demoRepo.criarCiclo(dados)).ok).toBe(false);
    await demoRepo.sairInterno();
    await demoRepo.loginInterno(DEMO_ACESSOS.rh, DEMO_ACESSOS.senha);
    expect((await demoRepo.criarCiclo(dados)).ok).toBe(true);
  });

  it("líder com 3 respostas: resultado oculto, sem número", async () => {
    await demoRepo.loginInterno(DEMO_ACESSOS.rh, DEMO_ACESSOS.senha);
    const r = await demoRepo.resultados({ cicloId: "ci_2026_2", liderId: "ld_4" });
    expect(r).toEqual({ oculto: true });
    const lideranca = await demoRepo.resultadosLideranca("ci_2026_2");
    expect(lideranca.haOcultos).toBe(true);
    expect(lideranca.linhas.length).toBeGreaterThan(0);
  });

  it("o recorte geral do ciclo encerrado tem dimensões nos três níveis de risco", async () => {
    await demoRepo.loginInterno(DEMO_ACESSOS.rh, DEMO_ACESSOS.senha);
    const r = await demoRepo.resultados({ cicloId: "ci_2026_2" });
    expect(r.oculto).toBe(false);
    if (!r.oculto) expect(new Set(r.dimensoes.map((d) => d.risco))).toEqual(new Set(["baixo", "moderado", "alto"]));
  });
});

describe("vagas", () => {
  const nova = { titulo: "Cozinheira", unidadeId: "un_pousada", setorId: "st_aeb", contrato: "CLT" as const, jornada: "Escala 6x1", descricao: "Preparo do café da manhã.", requisitos: ["Experiência"], beneficios: [], email: "rh@meritumhoteis.com.br" };

  it("seed: 3 publicadas na página pública; rascunho não aparece nem pelo endereço", async () => {
    const publicas = await demoRepo.vagasPublicadas();
    expect(publicas.map((v) => v.titulo).sort()).toEqual(["Camareira", "Garçom", "Recepcionista"]);
    expect(await demoRepo.vagaPorSlug("auxiliar-de-manutencao-hotel-colonial-iguacu")).toBeNull();
  });

  it("a Diretoria não cria vaga; o RH cria, publica e encerra (a página passa a dizer encerrada)", async () => {
    await demoRepo.loginInterno(DEMO_ACESSOS.diretoria, DEMO_ACESSOS.senha);
    expect((await demoRepo.salvarVaga(nova)).ok).toBe(false);
    await demoRepo.sairInterno();
    await demoRepo.loginInterno(DEMO_ACESSOS.rh, DEMO_ACESSOS.senha);
    const criada = await demoRepo.salvarVaga(nova);
    expect(criada.ok).toBe(true);
    if (!criada.ok) return;
    expect(criada.valor.status).toBe("rascunho");
    expect(criada.valor.slug).toBe("cozinheira-pousada-cataratas");
    expect((await demoRepo.publicarVaga(criada.valor.id)).ok).toBe(true);
    expect((await demoRepo.vagasPublicadas()).some((v) => v.slug === criada.valor.slug)).toBe(true);
    expect((await demoRepo.encerrarVaga(criada.valor.id)).ok).toBe(true);
    expect((await demoRepo.vagaPorSlug(criada.valor.slug))?.status).toBe("encerrada");
    expect((await demoRepo.vagasPublicadas()).some((v) => v.slug === criada.valor.slug)).toBe(false);
  });
});
