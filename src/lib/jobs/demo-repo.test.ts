import { beforeEach, describe, expect, it } from "vitest";
import { demoRepo } from "./demo-repo";
import { DEMO_ACESSOS } from "./demo-seed";
import { hoje, somarDias } from "./denuncia-regras";
import { CONFIG_INICIAL, QUESTIONARIO_INICIAL } from "./configuracoes";

const AVISO_PRIVACIDADE_VERSAO = CONFIG_INICIAL.avisoVersao;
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
    const login = await demoRepo.loginColaborador(DEMO_ACESSOS.cpf, DEMO_ACESSOS.senha, AVISO_PRIVACIDADE_VERSAO);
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
    await demoRepo.loginColaborador(DEMO_ACESSOS.cpf, DEMO_ACESSOS.senha, AVISO_PRIVACIDADE_VERSAO);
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

describe("configurações", () => {
  const entrarRh = () => demoRepo.loginInterno(DEMO_ACESSOS.rh, DEMO_ACESSOS.senha);
  const privacidade = { encarregadoNome: "Fulana de Tal", encarregadoEmail: "fulana@demo.com", guardaCadastroAnos: 6, guardaAvaliacoesAnos: 5 };

  it("valores iniciais; só o RH altera; Diretoria só vê", async () => {
    expect(await demoRepo.configuracoesPublicas()).toEqual(CONFIG_INICIAL);
    expect(await demoRepo.configuracoes()).toBeNull();
    await demoRepo.loginInterno(DEMO_ACESSOS.diretoria, DEMO_ACESSOS.senha);
    expect((await demoRepo.configuracoes())?.questionario.versao).toBe(1);
    expect((await demoRepo.salvarPrivacidade(privacidade)).ok).toBe(false);
    expect((await demoRepo.salvarPrazosCanal({ prazoRetornoDias: 5, prazoConclusaoDias: 20 })).ok).toBe(false);
  });

  it("privacidade: sobe a versão do aviso, registra no histórico e pede nova ciência no próximo acesso", async () => {
    // O colaborador já deu ciência da 1.0
    expect((await demoRepo.loginColaborador(DEMO_ACESSOS.cpf, DEMO_ACESSOS.senha, "1.0")).ok).toBe(true);
    await demoRepo.sairColaborador();
    await entrarRh();
    expect(await demoRepo.salvarPrivacidade({ ...CONFIG_INICIAL })).toEqual({ ok: false, erro: "Nenhuma alteração para salvar." });
    expect((await demoRepo.salvarPrivacidade({ ...privacidade, encarregadoEmail: "invalido" })).ok).toBe(false);
    const r = await demoRepo.salvarPrivacidade(privacidade);
    expect(r.ok && r.valor.avisoVersao).toBe("1.1");
    const painel = await demoRepo.configuracoes();
    expect(painel?.historico[0]).toMatchObject({ secao: "privacidade", usuarioNome: expect.any(String) });
    expect(painel?.historico[0].mudancas.map((m) => m.campo)).toEqual(["Encarregado de dados", "E-mail do encarregado", "Guarda do cadastro após o desligamento", "Versão do Aviso de Privacidade"]);
    // Próximo acesso: senha certa, mas sem sessão até a ciência da 1.1
    expect(await demoRepo.loginColaborador(DEMO_ACESSOS.cpf, DEMO_ACESSOS.senha)).toEqual({ ok: false, motivo: "aviso_privacidade", versao: "1.1" });
    expect(await demoRepo.loginColaborador(DEMO_ACESSOS.cpf, DEMO_ACESSOS.senha, "1.0")).toEqual({ ok: false, motivo: "aviso_privacidade", versao: "1.1" });
    expect(await demoRepo.sessaoColaborador()).toBeNull();
    expect((await demoRepo.loginColaborador(DEMO_ACESSOS.cpf, DEMO_ACESSOS.senha, "1.1")).ok).toBe(true);
  });

  it("Canal de Ética: os prazos mudam o indicador de atrasada", async () => {
    await entrarRh();
    const antes = (await demoRepo.resumo()).denunciasAtrasadas;
    expect((await demoRepo.salvarPrazosCanal({ prazoRetornoDias: 10, prazoConclusaoDias: 5 })).ok).toBe(false);
    expect((await demoRepo.salvarPrazosCanal({ prazoRetornoDias: 1, prazoConclusaoDias: 1 })).ok).toBe(true);
    const lista = await demoRepo.listarDenuncias();
    expect(lista.length).toBeGreaterThan(0);
    for (const d of lista) expect([d.prazos.retornoAte, d.prazos.conclusaoAte]).toEqual([somarDias(d.criadaEm, 1), somarDias(d.criadaEm, 1)]);
    // Abertas há mais de 1 dia sem conclusão: atrasadas
    expect(lista.filter((d) => !["concluida", "arquivada"].includes(d.status) && d.criadaEm < somarDias(hoje(), -1)).every((d) => d.prazos.atrasada)).toBe(true);
    expect((await demoRepo.resumo()).denunciasAtrasadas).toBeGreaterThanOrEqual(antes);
    expect((await demoRepo.configuracoes())?.historico[0].secao).toBe("canal");
  });

  it("questionário: bloqueado com ciclo aberto; nova versão vale para o próximo ciclo e não muda os anteriores", async () => {
    await entrarRh();
    const painel = (await demoRepo.configuracoes())!;
    expect(painel.cicloAberto).not.toBeNull();
    const edicao = QUESTIONARIO_INICIAL.map((d) => ({ id: d.id, perguntas: d.perguntas.map((p) => ({ id: p.id as string | null, texto: p.texto, negativa: !!p.negativa, ativa: p.ativa !== false })) }));
    // carga_2 deixa de ser negativa, carga_1 é desativada e entra uma pergunta nova
    edicao[0].perguntas[1].negativa = false;
    edicao[0].perguntas[0].ativa = false;
    edicao[0].perguntas.push({ id: null, texto: "Tenho pausas suficientes durante o turno.", negativa: false, ativa: true });
    expect((await demoRepo.salvarQuestionario(edicao)).ok).toBe(false);

    const ciclos = await demoRepo.listarCiclos();
    const encerrado = ciclos.find((c) => c.status === "encerrado")!;
    const resultadoAntes = await demoRepo.resultados({ cicloId: encerrado.id });
    const aberto = ciclos.find((c) => c.status === "aberto")!;
    expect((await demoRepo.encerrarCiclo(aberto.id)).ok).toBe(true);

    // Não dá para apagar pergunta nem deixar dimensão sem pergunta ativa
    expect((await demoRepo.salvarQuestionario(edicao.map((d, i) => (i === 0 ? { ...d, perguntas: d.perguntas.slice(1) } : d)))).ok).toBe(false);
    const r = await demoRepo.salvarQuestionario(edicao);
    expect(r.ok && r.valor.versao).toBe(2);
    if (!r.ok) return;
    expect(r.valor.dimensoes[0].perguntas.map((p) => p.id)).toEqual(["carga_1", "carga_2", "carga_3", "carga_4"]);
    // Os ciclos anteriores continuam calculados com a versão deles
    expect(await demoRepo.resultados({ cicloId: encerrado.id })).toEqual({ ...resultadoAntes, comentarios: expect.any(Array) });

    // Novo ciclo: usa a versão 2, e o colaborador responde só as perguntas ativas
    const novo = await demoRepo.criarCiclo({ titulo: "Teste", inicio: hoje(), fim: hoje(), unidadeIds: aberto.unidadeIds });
    expect(novo.ok && (await demoRepo.abrirCiclo(novo.valor.id)).ok).toBe(true);
    expect((await demoRepo.listarCiclos()).find((c) => c.titulo === "Teste")?.questionarioVersao).toBe(2);
    await demoRepo.loginColaborador(DEMO_ACESSOS.cpf, DEMO_ACESSOS.senha, AVISO_PRIVACIDADE_VERSAO);
    const minha = (await demoRepo.minhaAvaliacao())!;
    const ids = minha.dimensoes.flatMap((d) => d.perguntas.map((p) => p.id));
    expect(ids).not.toContain("carga_1");
    expect(ids).toContain("carga_4");
    expect((await demoRepo.responderAvaliacao(minha.ciclo.id, Object.fromEntries(ids.map((id) => [id, 3])), "")).ok).toBe(true);
    // Questionário ainda bloqueado (novo ciclo aberto) e histórico com a versão
    await entrarRh();
    expect((await demoRepo.salvarQuestionario(edicao)).ok).toBe(false);
    expect((await demoRepo.configuracoes())?.historico[0].mudancas.at(-1)).toEqual({ campo: "Versão do questionário", de: "1", para: "2" });
  });
});
