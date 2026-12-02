/**
 * Implementação do JobsRepo para o MODO DEMO: tudo fica no navegador (localStorage, prefixo "mn_jobs_demo_";
 * sessões no sessionStorage). Só para apresentação: não há segurança real aqui (no Supabase, senhas ficam no
 * Supabase Auth e as permissões nas políticas RLS). As regras de anonimato e de permissão, porém, são as
 * mesmas que a implementação definitiva precisa seguir.
 */
import { cpfValido, soDigitos } from "./cpf";
import {
  calcularPrazos, DESCRICAO_MAX, DESCRICAO_MIN, ENCERRADOS, gerarProtocolo, gerarSenhaAcompanhamento, hoje,
  normalizarProtocolo, normalizarSenha, somarDias,
} from "./denuncia-regras";
import { MIN_RESPOSTAS, contarRespondentes, notasPorDimensao, resultadoDoRecorte } from "./avaliacao-regras";
import {
  CONFIG_INICIAL, ERRO_CICLO_ABERTO, QUESTIONARIO_INICIAL, mudancasCanal, mudancasPrivacidade, proximaVersaoAviso, validarCanal,
  validarPrivacidade, validarQuestionario, type Configuracoes, type Mudanca, type QuestionarioVersao, type RegistroConfig, type SecaoConfig,
} from "./configuracoes";
import { COMENTARIO_MAX, NOME_DIMENSAO, perguntasDe, questionarioAtivo, type Dimensao } from "./questionario";
import {
  ACOES_SEED, AUDITORIA_SEED, COLABORADORES, seedAvaliacoes, seedVagas, DEMO_SENHA, INTERNOS, LIDERES, MENSAGENS_SEED, NOTAS_SEED, seedDenunciasEmDatas,
  SETORES, UNIDADES,
} from "./demo-seed";
import type { JobsRepo, LoginColaboradorResultado, Salvar } from "./repo";
import {
  CATEGORIAS, CONTRATOS, DESTINOS, STATUS, STATUS_ACAO,
  type Vaga, type VagaPublica,
  type Acao, type Ciclo, type ComentarioAvaliacao, type Participacao, type ParticipacaoUnidade, type Resposta,
  type Colaborador, type ColaboradorInput, type Denuncia, type DenunciaDetalhe, type DenunciaPublica, type DenunciaResumo,
  type EventoAuditoria, type FiltroColaboradores, type ID, type Lider, type MensagemDenuncia, type NotaInterna,
  type PapelInterno, type SessaoColaborador, type SessaoInterna, type Setor, type StatusDenuncia, type Unidade,
  type UsuarioInterno,
} from "./types";

const P = "mn_jobs_demo_";
/** Muda quando o formato dos dados fictícios mudar: força recarregar o seed */
const VERSAO = "6";

const K = {
  versao: P + "versao",
  unidades: P + "unidades",
  setores: P + "setores",
  lideres: P + "lideres",
  colaboradores: P + "colaboradores",
  /** colaboradorId -> hash da senha */
  senhas: P + "senhas",
  /** colaboradorId -> ciência do Aviso de Privacidade (versão e data) */
  avisos: P + "avisos_privacidade",
  internos: P + "internos",
  senhasInternas: P + "senhas_internas",
  denuncias: P + "denuncias",
  mensagens: P + "mensagens",
  notas: P + "notas_internas",
  auditoria: P + "auditoria",
  ciclos: P + "ciclos",
  participacoes: P + "participacoes",
  respostas: P + "respostas",
  comentarios: P + "comentarios",
  acoes: P + "acoes",
  vagas: P + "vagas",
  /** Configurações do RH, versões do questionário e histórico de alterações */
  config: P + "configuracoes",
  questionario: P + "questionario_versoes",
  configHistorico: P + "configuracoes_historico",
  sessaoColab: P + "sessao_colaborador",
  sessaoInterna: P + "sessao_interna",
};

/* ---------- Armazenamento (com try/catch: modo privado, cota cheia, armazenamento bloqueado) ---------- */

function ler<T>(chave: string, padrao: T, area: "local" | "session" = "local"): T {
  try {
    const s = (area === "local" ? localStorage : sessionStorage).getItem(chave);
    return s ? (JSON.parse(s) as T) : padrao;
  } catch {
    return padrao;
  }
}

function gravar(chave: string, valor: unknown, area: "local" | "session" = "local") {
  try {
    (area === "local" ? localStorage : sessionStorage).setItem(chave, JSON.stringify(valor));
  } catch {}
}

function apagar(chave: string, area: "local" | "session" = "local") {
  try {
    (area === "local" ? localStorage : sessionStorage).removeItem(chave);
  } catch {}
}

/**
 * Hash simples (FNV-1a, 2 x 32 bits) só para não deixar a senha legível no localStorage da demo.
 * Não é criptografia de verdade (no Supabase, quem cuida da senha é o Supabase Auth).
 * Síncrono e sem crypto.subtle porque a demo também abre pelo IP da rede (http), onde ele não existe.
 */
function hash(texto: string): string {
  let a = 0x811c9dc5, b = 0x01000193 ^ texto.length;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ (c + i), 0x01000193) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}
const hashSenha = (id: ID, senha: string) => hash(`mn:${id}:${senha}`);

const novoId = (prefixo: string) => `${prefixo}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/* ---------- Seed ---------- */

function carregarSeed() {
  gravar(K.unidades, UNIDADES);
  gravar(K.setores, SETORES);
  gravar(K.lideres, LIDERES);
  gravar(K.colaboradores, COLABORADORES);
  gravar(K.senhas, Object.fromEntries(COLABORADORES.filter((c) => c.senhaDefinida).map((c) => [c.id, hashSenha(c.id, DEMO_SENHA)])));
  gravar(K.internos, INTERNOS);
  gravar(K.senhasInternas, Object.fromEntries(INTERNOS.map((u) => [u.id, hashSenha(u.id, DEMO_SENHA)])));
  const agora = hoje();
  const dia = (n: number) => somarDias(agora, -n);
  // Momento fictício de auditoria e notas: a data com um horário de expediente
  const momento = (n: number, h = 10) => `${dia(n)}T${String(h).padStart(2, "0")}:00:00`;
  gravar(K.denuncias, seedDenunciasEmDatas(agora).map(({ senha, ...d }): Denuncia => {
    const base = { ...d, senhaHash: hashSenha(d.protocolo, senha) };
    return d.colaboradorId ? { ...base, identificacao: "identificada", colaboradorId: d.colaboradorId } : { ...base, identificacao: "anonima", colaboradorId: null };
  }));
  gravar(K.mensagens, MENSAGENS_SEED.map(({ dias, ...m }, i): MensagemDenuncia => ({ ...m, id: `ms_${i + 1}`, criadaEm: dia(dias) })));
  gravar(K.notas, NOTAS_SEED.map(({ dias, ...n }, i): NotaInterna => ({ ...n, id: `nt_${i + 1}`, em: momento(dias, 15) })));
  gravar(K.auditoria, AUDITORIA_SEED.map(({ dias, ...a }, i): EventoAuditoria => ({ ...a, id: `au_${i + 1}`, em: momento(dias, 9 + i) })));
  const av = seedAvaliacoes(agora);
  gravar(K.ciclos, av.ciclos);
  gravar(K.participacoes, av.participacoes);
  gravar(K.respostas, av.respostas);
  gravar(K.comentarios, av.comentarios);
  gravar(K.acoes, ACOES_SEED);
  gravar(K.vagas, seedVagas(agora));
  gravar(K.config, CONFIG_INICIAL);
  gravar(K.questionario, [{ versao: 1, dimensoes: QUESTIONARIO_INICIAL, criadaEm: momento(90) }] satisfies QuestionarioVersao[]);
  gravar(K.configHistorico, []);
  apagar(K.avisos);
  gravar(K.versao, VERSAO);
}

/** Primeira visita (ou seed de versão antiga): carrega os dados fictícios */
function garantirSeed() {
  if (ler<string | null>(K.versao, null) !== VERSAO) carregarSeed();
}

/* ---------- Leitura e permissões ---------- */

const colaboradores = () => ler<Colaborador[]>(K.colaboradores, []);
const sessaoInterna = () => ler<SessaoInterna | null>(K.sessaoInterna, null, "session");
const sessaoColab = () => ler<SessaoColaborador | null>(K.sessaoColab, null, "session");

const SEM_PERMISSAO = { ok: false as const, erro: "Sem permissão para alterar cadastros." };
const podeLer = () => sessaoInterna() !== null;
const podeEditar = () => sessaoInterna()?.papel === "rh";

/** Confere CPF, campos obrigatórios e referências (unidade, setor, líder). Devolve a mensagem de erro ou null. */
function validar(d: ColaboradorInput, outroId?: ID): string | null {
  if (!d.nome.trim()) return "Informe o nome.";
  if (!cpfValido(d.cpf)) return "CPF inválido.";
  const cpf = soDigitos(d.cpf);
  if (colaboradores().some((c) => c.cpf === cpf && c.id !== outroId)) return "Já existe um colaborador com este CPF.";
  if (!ler<Unidade[]>(K.unidades, []).some((u) => u.id === d.unidadeId)) return "Unidade inválida.";
  if (!ler<Setor[]>(K.setores, []).some((s) => s.id === d.setorId)) return "Setor inválido.";
  if (d.liderId && !ler<Lider[]>(K.lideres, []).some((l) => l.id === d.liderId)) return "Líder inválido.";
  if (!d.cargo.trim()) return "Informe o cargo.";
  if (d.dataAdmissao && !/^\d{4}-\d{2}-\d{2}$/.test(d.dataAdmissao)) return "Data de admissão inválida.";
  return null;
}

const limpar = (d: ColaboradorInput): ColaboradorInput => ({
  ...d,
  nome: d.nome.trim(),
  cpf: soDigitos(d.cpf),
  cargo: d.cargo.trim(),
  liderId: d.liderId || null,
  dataAdmissao: d.dataAdmissao || null,
});


/* ---------- Canal de Ética ---------- */

const denuncias = () => ler<Denuncia[]>(K.denuncias, []);
const mensagensDe = (id: ID) => ler<MensagemDenuncia[]>(K.mensagens, []).filter((m) => m.denunciaId === id);

/** O que cada papel pode ver: regra do repositório (no Supabase, política RLS), não só da tela */
const DESTINOS_DO_PAPEL: Record<PapelInterno, Denuncia["destino"][]> = {
  rh: ["rh_diretoria", "rh"],
  diretoria: ["rh_diretoria", "diretoria"],
};
const visiveis = (papel: PapelInterno) => denuncias().filter((d) => DESTINOS_DO_PAPEL[papel].includes(d.destino));

const nomeUnidade = (id: ID | null) => (id ? ler<Unidade[]>(K.unidades, []).find((u) => u.id === id)?.nome ?? null : null);
const nomeSetor = (id: ID | null) => (id ? ler<Setor[]>(K.setores, []).find((s) => s.id === id)?.nome ?? null : null);

function paraPublica(d: Denuncia): DenunciaPublica {
  return {
    id: d.id,
    protocolo: d.protocolo,
    categoria: d.categoria,
    unidade: nomeUnidade(d.unidadeId),
    identificacao: d.identificacao,
    status: d.status,
    historico: d.historico,
    criadaEm: d.criadaEm,
    // Sem notas internas e sem auditoria
    mensagens: mensagensDe(d.id).map(({ autor, texto, criadaEm }) => ({ autor, texto, criadaEm })),
    respostaFinal: d.status === "concluida" ? d.respostaFinal : null,
  };
}

function paraResumo(d: Denuncia): DenunciaResumo {
  return {
    id: d.id, protocolo: d.protocolo, categoria: d.categoria, unidade: nomeUnidade(d.unidadeId), setor: nomeSetor(d.setorId),
    status: d.status, destino: d.destino, identificacao: d.identificacao, criadaEm: d.criadaEm, primeiroRetornoEm: d.primeiroRetornoEm, prazos: calcularPrazos(d, hoje(), config()),
  };
}

function paraDetalhe(d: Denuncia): DenunciaDetalhe {
  const c = d.identificacao === "identificada" ? colaboradores().find((x) => x.id === d.colaboradorId) : undefined;
  return {
    ...paraResumo(d),
    quando: d.quando, descricao: d.descricao, envolvidos: d.envolvidos, testemunhas: d.testemunhas,
    historico: d.historico, respostaFinal: d.respostaFinal,
    colaborador: c ? { nome: c.nome, unidade: nomeUnidade(c.unidadeId) ?? "", setor: nomeSetor(c.setorId) ?? "" } : null,
    mensagens: mensagensDe(d.id),
    notas: ler<NotaInterna[]>(K.notas, []).filter((n) => n.denunciaId === d.id),
    auditoria: ler<EventoAuditoria[]>(K.auditoria, []).filter((a) => a.denunciaId === d.id).sort((a, b) => a.em.localeCompare(b.em)),
  };
}

const agoraIso = () => {
  const d = new Date();
  return `${hoje(d)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:00`;
};

function auditar(denunciaId: ID, s: SessaoInterna, acao: EventoAuditoria["acao"], detalhe: string) {
  const lista = ler<EventoAuditoria[]>(K.auditoria, []);
  gravar(K.auditoria, [...lista, { id: novoId("au"), denunciaId, usuarioNome: s.nome, papel: s.papel, acao, detalhe, em: agoraIso() }]);
}

function atualizar(id: ID, muda: (d: Denuncia) => Denuncia) {
  gravar(K.denuncias, denuncias().map((d) => (d.id === id ? muda(d) : d)));
}

/** Denúncia que a sessão interna pode ver (ou o erro) */
function daComissao(id: ID): { s: SessaoInterna; d: Denuncia } | { erro: string } {
  const s = sessaoInterna();
  if (!s) return { erro: "Sessão expirada. Entre de novo." };
  const d = visiveis(s.papel).find((x) => x.id === id);
  return d ? { s, d } : { erro: "Manifestação não encontrada." };
}

/** Primeira ação da comissão marca o primeiro retorno (prazo de 7 dias) */
const comRetorno = (d: Denuncia): Denuncia => (d.primeiroRetornoEm ? d : { ...d, primeiroRetornoEm: hoje() });

function porProtocolo(protocolo: string, senha: string): Denuncia | null {
  const p = normalizarProtocolo(protocolo);
  const d = denuncias().find((x) => x.protocolo === p);
  return d && d.senhaHash === hashSenha(d.protocolo, normalizarSenha(senha)) ? d : null;
}

function novaMensagemDenunciante(d: Denuncia, texto: string): boolean {
  const t = texto.trim();
  if (!t || t.length > DESCRICAO_MAX || ENCERRADOS.includes(d.status)) return false;
  gravar(K.mensagens, [...ler<MensagemDenuncia[]>(K.mensagens, []), { id: novoId("ms"), denunciaId: d.id, autor: "denunciante", texto: t, criadaEm: hoje() }]);
  return true;
}

/* ---------- Avaliações ---------- */

const ciclos = () => ler<Ciclo[]>(K.ciclos, []);

/* ---------- Configurações e questionário ---------- */

const config = () => ({ ...CONFIG_INICIAL, ...ler<Partial<Configuracoes>>(K.config, {}) });
const questionarios = () => ler<QuestionarioVersao[]>(K.questionario, []);
const questionarioAtual = (): QuestionarioVersao => questionarios().reduce<QuestionarioVersao | null>((a, q) => (!a || q.versao > a.versao ? q : a), null) ?? { versao: 1, dimensoes: QUESTIONARIO_INICIAL, criadaEm: "" };
/** Questionário da versão do ciclo (resultados de um ciclo sempre com a versão dele) */
const dimsDoCiclo = (c: Ciclo): Dimensao[] => questionarios().find((q) => q.versao === c.questionarioVersao)?.dimensoes ?? QUESTIONARIO_INICIAL;
const avisos = () => ler<Record<ID, { versao: string; cienciaEm: string }>>(K.avisos, {});
const registrarCiencia = (id: ID, versao: string) => gravar(K.avisos, { ...avisos(), [id]: { versao, cienciaEm: hoje() } });
const SO_RH_CONFIG = { ok: false as const, erro: "Só o RH pode alterar as configurações." };

function registrarConfig(secao: SecaoConfig, mudancas: Mudanca[]) {
  const s = sessaoInterna();
  const r: RegistroConfig = { id: novoId("cf"), em: agoraIso(), usuarioNome: s?.nome ?? "", secao, mudancas };
  gravar(K.configHistorico, [r, ...ler<RegistroConfig[]>(K.configHistorico, [])]);
}
const participacoes = () => ler<Participacao[]>(K.participacoes, []);
const respostasDo = (cicloId: ID) => ler<Resposta[]>(K.respostas, []).filter((r) => r.cicloId === cicloId);

/** Elegíveis: colaboradores ativos das unidades do ciclo */
const elegiveis = (c: Ciclo) => colaboradores().filter((x) => x.ativo && c.unidadeIds.includes(x.unidadeId));

/** Ciclo encerrado anterior (para comparação): pelas datas do ciclo, nunca das respostas (que não têm data) */
const cicloAnterior = (c: Ciclo) =>
  ciclos().filter((x) => x.status === "encerrado" && x.id !== c.id && x.fim < c.inicio).sort((a, b) => b.fim.localeCompare(a.fim))[0] ?? null;

const embaralhar = <T,>(lista: T[]) => lista.map((v) => [Math.random(), v] as const).sort((a, b) => a[0] - b[0]).map(([, v]) => v);

function noRecorte<T extends { unidadeId: ID; setorId: ID; liderId: ID | null }>(lista: T[], f: { unidadeId?: ID; setorId?: ID; liderId?: ID }) {
  return lista
    .filter((r) => !f.unidadeId || r.unidadeId === f.unidadeId)
    .filter((r) => !f.setorId || r.setorId === f.setorId)
    .filter((r) => !f.liderId || r.liderId === f.liderId);
}

const SO_RH = { ok: false as const, erro: "Só o RH pode criar, abrir e encerrar ciclos e cadastrar ações." };

function mudarCiclo(id: ID, muda: (c: Ciclo) => Ciclo | string) {
  if (!podeEditar()) return SO_RH;
  const lista = ciclos();
  const atual = lista.find((c) => c.id === id);
  if (!atual) return { ok: false as const, erro: "Ciclo não encontrado." };
  const r = muda(atual);
  if (typeof r === "string") return { ok: false as const, erro: r };
  gravar(K.ciclos, lista.map((c) => (c.id === id ? r : c)));
  return { ok: true as const, valor: r };
}

/* ---------- Vagas ---------- */

const vagas = () => ler<Vaga[]>(K.vagas, []);
const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** "Auxiliar de manutenção" + "Hotel Colonial Iguaçu" → "auxiliar-de-manutencao-hotel-colonial-iguacu" (único) */
function gerarSlug(titulo: string, unidade: string): string {
  const base = normalizar(`${titulo} ${unidade}`).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "vaga";
  const usados = new Set(vagas().map((v) => v.slug));
  let slug = base;
  for (let i = 2; usados.has(slug); i++) slug = `${base}-${i}`;
  return slug;
}

/** Só o que as páginas públicas precisam (sem ids internos e sem a data de criação) */
function paraVagaPublica(v: Vaga): VagaPublica {
  return {
    slug: v.slug, titulo: v.titulo, contrato: v.contrato, jornada: v.jornada, descricao: v.descricao,
    requisitos: v.requisitos, beneficios: v.beneficios, email: v.email, publicadaEm: v.publicadaEm, encerradaEm: v.encerradaEm,
    unidade: nomeUnidade(v.unidadeId) ?? "", setor: nomeSetor(v.setorId) ?? "", status: v.status === "encerrada" ? "encerrada" : "publicada",
  };
}

function mudarVaga(id: ID, muda: (v: Vaga) => Vaga | string) {
  if (!podeEditar()) return { ok: false as const, erro: "Só o RH pode alterar vagas." };
  const lista = vagas();
  const atual = lista.find((v) => v.id === id);
  if (!atual) return { ok: false as const, erro: "Vaga não encontrada." };
  const r = muda(atual);
  if (typeof r === "string") return { ok: false as const, erro: r };
  gravar(K.vagas, lista.map((v) => (v.id === id ? r : v)));
  return { ok: true as const, valor: r };
}

/* ---------- Repositório ---------- */

export const demoRepo: JobsRepo = {
  async loginColaborador(cpf, senha, avisoVersao): Promise<LoginColaboradorResultado> {
    garantirSeed();
    const c = colaboradores().find((x) => x.cpf === soDigitos(cpf));
    if (!c || !c.ativo) return { ok: false, motivo: "invalido" };
    if (!c.senhaDefinida) return { ok: false, motivo: "primeiro_acesso" };
    if (ler<Record<ID, string>>(K.senhas, {})[c.id] !== hashSenha(c.id, senha)) return { ok: false, motivo: "invalido" };
    // Aviso de Privacidade mudou desde a última ciência: a sessão só é criada com a ciência da versão atual
    const versao = config().avisoVersao;
    if (avisos()[c.id]?.versao !== versao) {
      if (avisoVersao !== versao) return { ok: false, motivo: "aviso_privacidade", versao };
      registrarCiencia(c.id, versao);
    }
    const sessao = { colaboradorId: c.id, nome: c.nome };
    gravar(K.sessaoColab, sessao, "session");
    return { ok: true, sessao };
  },

  async definirSenha(cpf, dataAdmissao, senha, avisoVersao) {
    garantirSeed();
    const lista = colaboradores();
    const c = lista.find((x) => x.cpf === soDigitos(cpf));
    if (!c || !c.ativo || c.senhaDefinida || !c.dataAdmissao || c.dataAdmissao !== dataAdmissao || senha.length < 8 || avisoVersao !== config().avisoVersao) return { ok: false };
    registrarCiencia(c.id, avisoVersao);
    gravar(K.senhas, { ...ler<Record<ID, string>>(K.senhas, {}), [c.id]: hashSenha(c.id, senha) });
    gravar(K.colaboradores, lista.map((x) => (x.id === c.id ? { ...x, senhaDefinida: true } : x)));
    const sessao = { colaboradorId: c.id, nome: c.nome };
    gravar(K.sessaoColab, sessao, "session");
    return { ok: true, sessao };
  },

  async sessaoColaborador() {
    const s = sessaoColab();
    // Cadastro desativado ou dados restaurados: a sessão deixa de valer
    if (s && !colaboradores().some((c) => c.id === s.colaboradorId && c.ativo)) {
      apagar(K.sessaoColab, "session");
      return null;
    }
    return s;
  },

  async meuPerfil() {
    garantirSeed();
    const s = sessaoColab();
    const c = s && colaboradores().find((x) => x.id === s.colaboradorId && x.ativo);
    if (!c) return null;
    return {
      id: c.id,
      nome: c.nome,
      cargo: c.cargo,
      unidade: ler<Unidade[]>(K.unidades, []).find((u) => u.id === c.unidadeId)?.nome ?? "",
      setor: ler<Setor[]>(K.setores, []).find((x) => x.id === c.setorId)?.nome ?? "",
    };
  },

  async sairColaborador() {
    apagar(K.sessaoColab, "session");
  },

  async loginInterno(email, senha) {
    garantirSeed();
    const u = ler<UsuarioInterno[]>(K.internos, []).find((x) => x.email === email.trim().toLowerCase());
    if (!u || ler<Record<ID, string>>(K.senhasInternas, {})[u.id] !== hashSenha(u.id, senha)) return null;
    const sessao: SessaoInterna = { usuarioId: u.id, nome: u.nome, email: u.email, papel: u.papel };
    gravar(K.sessaoInterna, sessao, "session");
    return sessao;
  },

  async sessaoInterna() {
    return sessaoInterna();
  },

  async sairInterno() {
    apagar(K.sessaoInterna, "session");
  },

  async listarUnidades() {
    garantirSeed();
    return ler<Unidade[]>(K.unidades, []);
  },

  async listarSetores() {
    garantirSeed();
    return ler<Setor[]>(K.setores, []);
  },

  async listarLideres() {
    garantirSeed();
    return podeLer() ? ler<Lider[]>(K.lideres, []) : [];
  },

  async salvarLider(dados): Promise<Salvar<Lider>> {
    garantirSeed();
    if (!podeEditar()) return SEM_PERMISSAO;
    const { id, ...resto } = dados;
    const d = { ...resto, nome: resto.nome.trim(), cargo: resto.cargo.trim() };
    if (!d.nome) return { ok: false, erro: "Informe o nome do líder." };
    if (!nomeUnidade(d.unidadeId)) return { ok: false, erro: "Unidade inválida." };
    if (!nomeSetor(d.setorId)) return { ok: false, erro: "Setor inválido." };
    const lista = ler<Lider[]>(K.lideres, []);
    if (id) {
      if (!lista.some((l) => l.id === id)) return { ok: false, erro: "Líder não encontrado." };
      const novo = { ...d, id };
      gravar(K.lideres, lista.map((l) => (l.id === id ? novo : l)));
      return { ok: true, valor: novo };
    }
    const novo = { ...d, id: novoId("ld") };
    gravar(K.lideres, [...lista, novo]);
    return { ok: true, valor: novo };
  },

  async listarColaboradores(filtro: FiltroColaboradores = {}) {
    garantirSeed();
    if (!podeLer()) return [];
    const busca = normalizar(filtro.busca ?? "");
    const buscaCpf = soDigitos(filtro.busca ?? "");
    return colaboradores()
      .filter((c) => !filtro.unidadeId || c.unidadeId === filtro.unidadeId)
      .filter((c) => !filtro.setorId || c.setorId === filtro.setorId)
      .filter((c) => !busca || normalizar(c.nome).includes(busca) || normalizar(c.cargo).includes(busca) || (buscaCpf.length >= 3 && c.cpf.includes(buscaCpf)))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  },

  async salvarColaborador(dados): Promise<Salvar<Colaborador>> {
    garantirSeed();
    if (!podeEditar()) return SEM_PERMISSAO;
    const { id, ...resto } = dados;
    const d = limpar(resto);
    const erro = validar(d, id);
    if (erro) return { ok: false, erro };
    const lista = colaboradores();
    if (id) {
      const atual = lista.find((c) => c.id === id);
      if (!atual) return { ok: false, erro: "Colaborador não encontrado." };
      const novo: Colaborador = { ...atual, ...d };
      gravar(K.colaboradores, lista.map((c) => (c.id === id ? novo : c)));
      return { ok: true, valor: novo };
    }
    const novo: Colaborador = { ...d, id: novoId("cb"), senhaDefinida: false };
    gravar(K.colaboradores, [...lista, novo]);
    return { ok: true, valor: novo };
  },

  async definirAtivo(id, ativo): Promise<Salvar<Colaborador>> {
    if (!podeEditar()) return SEM_PERMISSAO;
    const lista = colaboradores();
    const atual = lista.find((c) => c.id === id);
    if (!atual) return { ok: false, erro: "Colaborador não encontrado." };
    const novo = { ...atual, ativo };
    gravar(K.colaboradores, lista.map((c) => (c.id === id ? novo : c)));
    return { ok: true, valor: novo };
  },

  async importarColaboradores(linhas) {
    garantirSeed();
    if (!podeEditar()) return { importados: 0, erros: linhas.map((_, i) => ({ linha: i + 1, erro: SEM_PERMISSAO.erro })) };
    let importados = 0;
    const erros: { linha: number; erro: string }[] = [];
    for (const [i, linha] of linhas.entries()) {
      const d = limpar(linha);
      const erro = validar(d);
      if (erro) { erros.push({ linha: i + 1, erro }); continue; }
      // grava uma a uma: a validação seguinte já enxerga o CPF desta linha
      gravar(K.colaboradores, [...colaboradores(), { ...d, id: novoId("cb"), senhaDefinida: false }]);
      importados++;
    }
    return { importados, erros };
  },

  async resumo() {
    garantirSeed();
    const lista = podeLer() ? colaboradores() : [];
    const ativos = lista.filter((c) => c.ativo);
    const papel = sessaoInterna()?.papel;
    const minhas = papel ? visiveis(papel) : [];
    return {
      colaboradoresAtivos: ativos.length,
      colaboradoresInativos: lista.length - ativos.length,
      primeirosAcessosPendentes: ativos.filter((c) => !c.senhaDefinida).length,
      lideres: podeLer() ? ler<Lider[]>(K.lideres, []).length : 0,
      porUnidade: ler<Unidade[]>(K.unidades, []).map((u) => {
        const daUnidade = ativos.filter((c) => c.unidadeId === u.id);
        return { unidade: u.nome, ativos: daUnidade.length, pendentes: daUnidade.filter((c) => !c.senhaDefinida).length };
      }),
      denunciasPorStatus: Object.fromEntries((Object.keys(STATUS) as StatusDenuncia[]).map((st) => [st, minhas.filter((d) => d.status === st).length])) as Record<StatusDenuncia, number>,
      denunciasAtrasadas: minhas.filter((d) => calcularPrazos(d, hoje(), config()).atrasada).length,
      vagasPublicadas: podeLer() ? vagas().filter((v) => v.status === "publicada").length : 0,
      avaliacaoAberta: (() => {
        const c = podeLer() ? ciclos().find((x) => x.status === "aberto") : undefined;
        if (!c) return null;
        const quem = new Set(participacoes().filter((p) => p.cicloId === c.id).map((p) => p.colaboradorId));
        const todos = elegiveis(c);
        return { titulo: c.titulo, percentual: todos.length ? Math.round((todos.filter((x) => quem.has(x.id)).length / todos.length) * 100) : 0 };
      })(),
      ultimoEncerrado: (() => {
        const c = podeLer() ? ciclos().filter((x) => x.status === "encerrado").sort((a, b) => b.fim.localeCompare(a.fim))[0] : undefined;
        if (!c) return null;
        const r = resultadoDoRecorte(respostasDo(c.id), dimsDoCiclo(c));
        return { titulo: c.titulo, dimensoesAlto: r.oculto ? [] : r.dimensoes.filter((d) => d.risco === "alto").map((d) => d.nome) };
      })(),
    };
  },

  async criarDenuncia(dados) {
    garantirSeed();
    const descricao = dados.descricao.trim();
    if (!(dados.categoria in CATEGORIAS) || !(dados.destino in DESTINOS)) throw new Error("Dados inválidos.");
    if (descricao.length < DESCRICAO_MIN || descricao.length > DESCRICAO_MAX) throw new Error("Descrição fora do tamanho permitido.");
    const criadaEm = hoje();
    const protocolo = gerarProtocolo(new Set(denuncias().map((d) => d.protocolo)));
    const senha = gerarSenhaAcompanhamento();
    // Só a data (sem hora), nada de IP ou navegador
    const base = {
      id: novoId("dn"), protocolo, senhaHash: hashSenha(protocolo, senha), categoria: dados.categoria,
      unidadeId: nomeUnidade(dados.unidadeId) ? dados.unidadeId : null,
      setorId: nomeSetor(dados.setorId) ? dados.setorId : null,
      quando: { data: dados.quando.frequente ? null : dados.quando.data || null, frequente: dados.quando.frequente },
      descricao, envolvidos: dados.envolvidos.trim(), testemunhas: dados.testemunhas.trim(), destino: dados.destino,
      status: "recebida" as const, historico: [{ status: "recebida" as const, data: criadaEm }], criadaEm,
      primeiroRetornoEm: null, encerradaEm: null, respostaFinal: null,
    };
    let denuncia: Denuncia;
    if (dados.identificacao === "identificada") {
      // Identificada: o colaboradorId vem da sessão, nunca de um campo do formulário
      const s = await demoRepo.sessaoColaborador();
      if (!s) throw new Error("Para se identificar, entre com seu CPF e senha.");
      denuncia = { ...base, identificacao: "identificada", colaboradorId: s.colaboradorId };
    } else {
      // Anônima: nada de quem enviou (nem sessão, nem hora)
      denuncia = { ...base, identificacao: "anonima", colaboradorId: null };
    }
    gravar(K.denuncias, [...denuncias(), denuncia]);
    return { protocolo, senha, criadaEm };
  },

  async acompanharDenuncia(protocolo, senha) {
    garantirSeed();
    const d = porProtocolo(protocolo, senha);
    return d ? paraPublica(d) : null;
  },

  async responderComoDenunciante(protocolo, senha, texto) {
    const d = porProtocolo(protocolo, senha);
    return d ? novaMensagemDenunciante(d, texto) : false;
  },

  async minhasDenuncias() {
    garantirSeed();
    const s = await demoRepo.sessaoColaborador();
    if (!s) return [];
    return denuncias()
      .filter((d) => d.identificacao === "identificada" && d.colaboradorId === s.colaboradorId)
      .sort((a, b) => b.criadaEm.localeCompare(a.criadaEm))
      .map(paraPublica);
  },

  async responderMinhaDenuncia(id, texto) {
    const s = await demoRepo.sessaoColaborador();
    const d = s && denuncias().find((x) => x.id === id && x.identificacao === "identificada" && x.colaboradorId === s.colaboradorId);
    return d ? novaMensagemDenunciante(d, texto) : false;
  },

  async listarDenuncias(filtro = {}) {
    garantirSeed();
    const s = sessaoInterna();
    if (!s) return [];
    return visiveis(s.papel)
      .filter((d) => !filtro.status || d.status === filtro.status)
      .filter((d) => !filtro.categoria || d.categoria === filtro.categoria)
      .filter((d) => !filtro.unidadeId || d.unidadeId === filtro.unidadeId)
      .filter((d) => !filtro.de || d.criadaEm >= filtro.de)
      .filter((d) => !filtro.ate || d.criadaEm <= filtro.ate)
      .sort((a, b) => b.criadaEm.localeCompare(a.criadaEm))
      .map(paraResumo);
  },

  async abrirDenuncia(id) {
    garantirSeed();
    const r = daComissao(id);
    if ("erro" in r) return null;
    // Auditoria: quem abriu (uma vez a cada 30 minutos por pessoa, para não repetir a cada clique)
    const ultimo = ler<EventoAuditoria[]>(K.auditoria, []).filter((a) => a.denunciaId === id && a.usuarioNome === r.s.nome && a.acao === "abriu").pop();
    if (!ultimo || Date.now() - new Date(ultimo.em).getTime() > 30 * 60 * 1000) auditar(id, r.s, "abriu", "Abriu a manifestação");
    return paraDetalhe(r.d);
  },

  async mudarStatus(id, status, justificativa, respostaFinal) {
    const r = daComissao(id);
    if ("erro" in r) return { ok: false, erro: r.erro };
    const { s, d } = r;
    const j = justificativa.trim();
    if (!(status in STATUS)) return { ok: false, erro: "Status inválido." };
    if (ENCERRADOS.includes(d.status)) return { ok: false, erro: "Esta manifestação já foi encerrada." };
    if (status === d.status) return { ok: false, erro: "Escolha um status diferente do atual." };
    if (!j) return { ok: false, erro: "A justificativa é obrigatória." };
    const resposta = (respostaFinal ?? "").trim();
    if (status === "concluida" && !resposta) return { ok: false, erro: "Escreva a resposta final ao denunciante." };
    const data = hoje();
    atualizar(id, (x) => ({
      ...comRetorno(x),
      status,
      historico: [...x.historico, { status: status as StatusDenuncia, data }],
      encerradaEm: ENCERRADOS.includes(status) ? data : null,
      respostaFinal: status === "concluida" ? resposta : x.respostaFinal,
    }));
    auditar(id, s, "status", `De ${STATUS[d.status]} para ${STATUS[status]}. Justificativa: ${j}`);
    return { ok: true, valor: paraDetalhe(denuncias().find((x) => x.id === id)!) };
  },

  async enviarMensagemComissao(id, texto) {
    const r = daComissao(id);
    if ("erro" in r) return { ok: false, erro: r.erro };
    const t = texto.trim();
    if (!t) return { ok: false, erro: "Escreva a mensagem." };
    if (ENCERRADOS.includes(r.d.status)) return { ok: false, erro: "Esta manifestação já foi encerrada." };
    gravar(K.mensagens, [...ler<MensagemDenuncia[]>(K.mensagens, []), { id: novoId("ms"), denunciaId: id, autor: "comissao", texto: t, criadaEm: hoje() }]);
    atualizar(id, comRetorno);
    auditar(id, r.s, "mensagem", "Enviou mensagem ao denunciante");
    return { ok: true, valor: paraDetalhe(denuncias().find((x) => x.id === id)!) };
  },

  async adicionarNotaInterna(id, texto) {
    const r = daComissao(id);
    if ("erro" in r) return { ok: false, erro: r.erro };
    const t = texto.trim();
    if (!t) return { ok: false, erro: "Escreva a nota." };
    gravar(K.notas, [...ler<NotaInterna[]>(K.notas, []), { id: novoId("nt"), denunciaId: id, autorNome: r.s.nome, texto: t, em: agoraIso() }]);
    auditar(id, r.s, "nota", "Adicionou nota interna");
    return { ok: true, valor: paraDetalhe(denuncias().find((x) => x.id === id)!) };
  },

  async minhaAvaliacao() {
    garantirSeed();
    const s = sessaoColab();
    const c = s && colaboradores().find((x) => x.id === s.colaboradorId && x.ativo);
    if (!c) return null;
    const ciclo = ciclos().find((x) => x.status === "aberto" && x.unidadeIds.includes(c.unidadeId));
    if (!ciclo) return null;
    const p = participacoes().find((x) => x.cicloId === ciclo.id && x.colaboradorId === c.id);
    return { ciclo: { id: ciclo.id, titulo: ciclo.titulo, fim: ciclo.fim }, respondidaEm: p?.data ?? null, dimensoes: questionarioAtivo(dimsDoCiclo(ciclo)) };
  },

  async responderAvaliacao(cicloId, respostas, comentario) {
    garantirSeed();
    const s = sessaoColab();
    const c = s && colaboradores().find((x) => x.id === s.colaboradorId && x.ativo);
    if (!c) return { ok: false, erro: "Sessão expirada. Entre de novo." };
    const ciclo = ciclos().find((x) => x.id === cicloId);
    if (!ciclo || ciclo.status !== "aberto" || !ciclo.unidadeIds.includes(c.unidadeId)) return { ok: false, erro: "Esta avaliação não está aberta para você." };
    if (participacoes().some((x) => x.cicloId === cicloId && x.colaboradorId === c.id)) return { ok: false, erro: "Você já respondeu esta avaliação." };
    // Só as perguntas ativas na versão do questionário do ciclo
    const perguntas = perguntasDe(questionarioAtivo(dimsDoCiclo(ciclo)));
    if (perguntas.some((p) => ![1, 2, 3, 4, 5].includes(respostas[p.id]))) return { ok: false, erro: "Responda todas as perguntas." };
    const texto = comentario.trim().slice(0, COMENTARIO_MAX);
    const data = hoje();
    // 1) Participação: só QUE a pessoa respondeu
    gravar(K.participacoes, [...participacoes(), { cicloId, colaboradorId: c.id, data }]);
    // 2) Respostas: sem colaboradorId e sem data (só o ciclo), com líder, unidade e setor para os recortes
    const base = { cicloId, liderId: c.liderId, unidadeId: c.unidadeId, setorId: c.setorId };
    gravar(K.respostas, [...ler<Resposta[]>(K.respostas, []), ...perguntas.map((p): Resposta => ({ ...base, id: novoId("rs"), perguntaId: p.id, valor: respostas[p.id] }))]);
    // 3) Comentário: lista separada, sem colaboradorId e sem data
    if (texto) gravar(K.comentarios, [...ler<ComentarioAvaliacao[]>(K.comentarios, []), { id: novoId("cm"), cicloId, liderId: c.liderId, unidadeId: c.unidadeId, setorId: c.setorId, texto }]);
    return { ok: true, valor: { data } };
  },

  async listarCiclos() {
    garantirSeed();
    return podeLer() ? [...ciclos()].sort((a, b) => b.inicio.localeCompare(a.inicio)) : [];
  },

  async criarCiclo(dados) {
    garantirSeed();
    if (!podeEditar()) return SO_RH;
    const titulo = dados.titulo.trim();
    if (!titulo) return { ok: false, erro: "Informe o nome do ciclo." };
    if (!dados.inicio || !dados.fim || dados.fim < dados.inicio) return { ok: false, erro: "Confira as datas de início e fim." };
    const unidades = ler<Unidade[]>(K.unidades, []).map((u) => u.id);
    const unidadeIds = dados.unidadeIds.filter((u) => unidades.includes(u));
    if (!unidadeIds.length) return { ok: false, erro: "Escolha ao menos uma unidade." };
    const ciclo: Ciclo = { id: novoId("ci"), titulo, inicio: dados.inicio, fim: dados.fim, unidadeIds, status: "rascunho", questionarioVersao: questionarioAtual().versao };
    gravar(K.ciclos, [...ciclos(), ciclo]);
    return { ok: true, valor: ciclo };
  },

  async abrirCiclo(id) {
    return mudarCiclo(id, (c) => {
      if (c.status !== "rascunho") return "Só um ciclo em rascunho pode ser aberto.";
      if (ciclos().some((x) => x.status === "aberto")) return "Já existe um ciclo aberto. Encerre-o antes de abrir outro.";
      // Fixa a versão do questionário em uso (não muda enquanto o ciclo estiver aberto)
      return { ...c, status: "aberto", questionarioVersao: questionarioAtual().versao };
    });
  },

  async encerrarCiclo(id) {
    return mudarCiclo(id, (c) => (c.status !== "aberto" ? "Só um ciclo aberto pode ser encerrado." : { ...c, status: "encerrado" }));
  },

  async participacao(cicloId) {
    garantirSeed();
    const c = ciclos().find((x) => x.id === cicloId);
    const vazio = { unidade: "Total", respondentes: 0, elegiveis: 0, percentual: 0 };
    if (!podeLer() || !c) return { total: vazio, porUnidade: [] };
    const quem = new Set(participacoes().filter((p) => p.cicloId === cicloId).map((p) => p.colaboradorId));
    const linha = (unidade: string, lista: Colaborador[]): ParticipacaoUnidade => {
      const respondentes = lista.filter((x) => quem.has(x.id)).length;
      return { unidade, respondentes, elegiveis: lista.length, percentual: lista.length ? Math.round((respondentes / lista.length) * 100) : 0 };
    };
    const todos = elegiveis(c);
    const unidades = ler<Unidade[]>(K.unidades, []).filter((u) => c.unidadeIds.includes(u.id));
    // Só por unidade: por setor ou líder daria para deduzir quem faltou
    return { total: linha("Total", todos), porUnidade: unidades.map((u) => linha(u.nome, todos.filter((x) => x.unidadeId === u.id))) };
  },

  async resultados(filtro) {
    garantirSeed();
    const c = ciclos().find((x) => x.id === filtro.cicloId);
    if (!podeLer() || !c) return { oculto: true };
    const atual = resultadoDoRecorte(noRecorte(respostasDo(c.id), filtro), dimsDoCiclo(c));
    // Anonimato: abaixo de 5 respondentes não sai nenhum número (nem comentário)
    if (atual.oculto) return { oculto: true };
    const ant = cicloAnterior(c);
    // O ciclo anterior com a versão DELE (pergunta que mudou de sentido continua calculada certo)
    const anterior = ant ? resultadoDoRecorte(noRecorte(respostasDo(ant.id), filtro), dimsDoCiclo(ant)) : null;
    const notaAnterior = (id: string) => (anterior && !anterior.oculto ? anterior.dimensoes.find((d) => d.id === id)?.nota ?? null : null);
    const comentarios = noRecorte(ler<ComentarioAvaliacao[]>(K.comentarios, []).filter((x) => x.cicloId === c.id), filtro).map((x) => x.texto);
    return {
      oculto: false,
      respondentes: atual.respondentes,
      dimensoes: atual.dimensoes.map((d) => ({ ...d, anterior: notaAnterior(d.id) })),
      cicloAnterior: anterior && !anterior.oculto && ant ? ant.titulo : null,
      comentarios: embaralhar(comentarios),
    };
  },

  async resultadosLideranca(cicloId, unidadeId) {
    garantirSeed();
    const ciclo = ciclos().find((x) => x.id === cicloId);
    if (!podeLer() || !ciclo) return { linhas: [], haOcultos: false };
    const dims = dimsDoCiclo(ciclo);
    const resp = noRecorte(respostasDo(cicloId), { unidadeId });
    const linhas = [];
    let haOcultos = false;
    for (const l of ler<Lider[]>(K.lideres, [])) {
      const doLider = resp.filter((r) => r.liderId === l.id);
      if (!doLider.length) continue;
      if (contarRespondentes(doLider) < MIN_RESPOSTAS) { haOcultos = true; continue; }
      const lid = notasPorDimensao(doLider, dims.filter((d) => d.sobreLider))[0];
      if (lid) linhas.push({ lider: l.nome, nota: lid.nota, risco: lid.risco });
    }
    return { linhas: linhas.sort((a, b) => a.nota - b.nota), haOcultos };
  },

  async relatorioPorUnidade(cicloId) {
    garantirSeed();
    const ciclo = ciclos().find((x) => x.id === cicloId);
    if (!podeLer() || !ciclo) return [];
    const resp = respostasDo(cicloId);
    const recortes = [{ id: undefined as ID | undefined, nome: "Todas as unidades" }, ...ler<Unidade[]>(K.unidades, []).map((u) => ({ id: u.id as ID | undefined, nome: u.nome }))];
    return recortes.map(({ id, nome }) => {
      const r = resultadoDoRecorte(noRecorte(resp, { unidadeId: id }), dimsDoCiclo(ciclo));
      return r.oculto ? { unidade: nome, oculto: true, dimensoes: [] } : { unidade: nome, oculto: false, dimensoes: r.dimensoes.map(({ nome: n, nota, risco }) => ({ nome: n, nota, risco })) };
    });
  },

  async configuracoesPublicas() {
    garantirSeed();
    return config();
  },

  async configuracoes() {
    garantirSeed();
    if (!podeLer()) return null;
    return {
      config: config(),
      questionario: questionarioAtual(),
      cicloAberto: ciclos().find((c) => c.status === "aberto")?.titulo ?? null,
      historico: ler<RegistroConfig[]>(K.configHistorico, []),
    };
  },

  async salvarPrivacidade(dados) {
    garantirSeed();
    if (!podeEditar()) return SO_RH_CONFIG;
    const v = validarPrivacidade(dados);
    if (!v.ok) return v;
    const atual = config();
    const mudancas = mudancasPrivacidade(atual, v.valor);
    if (!mudancas.length) return { ok: false, erro: "Nenhuma alteração para salvar." };
    // Encarregado ou prazos de guarda mudaram: nova versão do aviso (nova ciência no próximo acesso)
    const nova = { ...atual, ...v.valor, avisoVersao: proximaVersaoAviso(atual.avisoVersao), avisoVersaoEm: hoje() };
    gravar(K.config, nova);
    registrarConfig("privacidade", [...mudancas, { campo: "Versão do Aviso de Privacidade", de: atual.avisoVersao, para: nova.avisoVersao }]);
    return { ok: true, valor: nova };
  },

  async salvarPrazosCanal(dados) {
    garantirSeed();
    if (!podeEditar()) return SO_RH_CONFIG;
    const v = validarCanal(dados);
    if (!v.ok) return v;
    const atual = config();
    const mudancas = mudancasCanal(atual, v.valor);
    if (!mudancas.length) return { ok: false, erro: "Nenhuma alteração para salvar." };
    const nova = { ...atual, ...v.valor };
    gravar(K.config, nova);
    registrarConfig("canal", mudancas);
    return { ok: true, valor: nova };
  },

  async salvarQuestionario(dimensoes) {
    garantirSeed();
    if (!podeEditar()) return SO_RH_CONFIG;
    if (ciclos().some((c) => c.status === "aberto")) return { ok: false, erro: ERRO_CICLO_ABERTO };
    const atual = questionarioAtual();
    const v = validarQuestionario(dimensoes, atual.dimensoes);
    if (!v.ok) return v;
    const nova: QuestionarioVersao = { versao: atual.versao + 1, dimensoes: v.valor.dimensoes, criadaEm: agoraIso() };
    gravar(K.questionario, [...questionarios(), nova]);
    registrarConfig("questionario", [...v.valor.mudancas, { campo: "Versão do questionário", de: String(atual.versao), para: String(nova.versao) }]);
    return { ok: true, valor: nova };
  },

  async listarAcoes() {
    garantirSeed();
    return podeLer() ? ler<Acao[]>(K.acoes, []) : [];
  },

  async salvarAcao(dados) {
    garantirSeed();
    if (!podeEditar()) return SO_RH;
    const titulo = dados.titulo.trim();
    if (!titulo) return { ok: false, erro: "Informe o título da ação." };
    if (!(dados.status in STATUS_ACAO)) return { ok: false, erro: "Status inválido." };
    const { id, ...resto } = dados;
    const limpo = { ...resto, titulo, responsavel: dados.responsavel.trim(), dimensaoId: dados.dimensaoId || null, unidadeId: dados.unidadeId || null, prazo: dados.prazo || null };
    const lista = ler<Acao[]>(K.acoes, []);
    if (id) {
      if (!lista.some((a) => a.id === id)) return { ok: false, erro: "Ação não encontrada." };
      const nova = { ...limpo, id };
      gravar(K.acoes, lista.map((a) => (a.id === id ? nova : a)));
      return { ok: true, valor: nova };
    }
    const nova = { ...limpo, id: novoId("ac") };
    gravar(K.acoes, [...lista, nova]);
    return { ok: true, valor: nova };
  },

  async acoesPublicadas() {
    garantirSeed();
    return ler<Acao[]>(K.acoes, []).filter((a) => a.publicada).map((a) => ({ id: a.id, titulo: a.titulo, dimensao: a.dimensaoId ? NOME_DIMENSAO[a.dimensaoId] ?? null : null, status: a.status }));
  },

  async listarVagas() {
    garantirSeed();
    return podeLer() ? [...vagas()].sort((a, b) => b.criadaEm.localeCompare(a.criadaEm)) : [];
  },

  async salvarVaga(dados) {
    garantirSeed();
    if (!podeEditar()) return { ok: false, erro: "Só o RH pode alterar vagas." };
    const limpa = (l: string[]) => l.map((x) => x.trim()).filter(Boolean);
    const d = { ...dados, titulo: dados.titulo.trim(), jornada: dados.jornada.trim(), descricao: dados.descricao.trim(), email: dados.email.trim().toLowerCase(), requisitos: limpa(dados.requisitos), beneficios: limpa(dados.beneficios) };
    if (!d.titulo) return { ok: false, erro: "Informe o título da vaga." };
    if (!nomeUnidade(d.unidadeId)) return { ok: false, erro: "Escolha a unidade." };
    if (!nomeSetor(d.setorId)) return { ok: false, erro: "Escolha o setor." };
    if (!CONTRATOS.includes(d.contrato)) return { ok: false, erro: "Escolha o tipo de contrato." };
    if (!d.descricao) return { ok: false, erro: "Escreva a descrição da vaga." };
    if (!EMAIL_VALIDO.test(d.email)) return { ok: false, erro: "Informe um endereço válido para as candidaturas." };
    const { id, ...campos } = d;
    if (id) {
      return mudarVaga(id, (v) => (v.status === "encerrada" ? "Vaga encerrada não pode ser editada." : { ...v, ...campos }));
    }
    const nova: Vaga = { ...campos, id: novoId("vg"), slug: gerarSlug(campos.titulo, nomeUnidade(campos.unidadeId) ?? ""), status: "rascunho", criadaEm: hoje(), publicadaEm: null, encerradaEm: null };
    gravar(K.vagas, [...vagas(), nova]);
    return { ok: true, valor: nova };
  },

  async publicarVaga(id) {
    return mudarVaga(id, (v) => (v.status !== "rascunho" ? "Só uma vaga em rascunho pode ser publicada." : { ...v, status: "publicada", publicadaEm: hoje() }));
  },

  async despublicarVaga(id) {
    return mudarVaga(id, (v) => (v.status !== "publicada" ? "Só uma vaga publicada pode voltar para rascunho." : { ...v, status: "rascunho" }));
  },

  async encerrarVaga(id) {
    return mudarVaga(id, (v) => (v.status === "encerrada" ? "A vaga já está encerrada." : { ...v, status: "encerrada", encerradaEm: hoje() }));
  },

  async vagasPublicadas() {
    garantirSeed();
    return vagas().filter((v) => v.status === "publicada").sort((a, b) => (b.publicadaEm ?? "").localeCompare(a.publicadaEm ?? "")).map(paraVagaPublica);
  },

  async vagaPorSlug(slug) {
    garantirSeed();
    const v = vagas().find((x) => x.slug === slug && x.status !== "rascunho");
    return v ? paraVagaPublica(v) : null;
  },

  async restaurarDemo() {
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith(P)) localStorage.removeItem(k);
    } catch {}
    apagar(K.sessaoColab, "session");
    carregarSeed();
    // A sessão interna continua (os usuários internos do seed são os mesmos)
  },
};
