import "server-only";
/**
 * Implementação do JobsRepo NO SERVIDOR, com o Supabase (chave secreta). Uma instância por pedido, com a sessão
 * lida do cookie: toda permissão é conferida aqui, a partir da sessão, nunca de dados enviados pelo navegador.
 * Os argumentos chegam da rede: cada método confere tipos e tamanhos antes de usar.
 *
 * Anonimato (regras em SUPABASE.md): respostas e comentários só pelas funções agregadas do banco (o service_role
 * nem tem acesso às tabelas); denúncia anônima nunca olha a sessão.
 */
import { cpfValido, soDigitos } from "../cpf";
import {
  calcularPrazos, DESCRICAO_MAX, DESCRICAO_MIN, ENCERRADOS, gerarSenhaAcompanhamento, normalizarProtocolo, normalizarSenha,
} from "../denuncia-regras";
import { notasDeMedias } from "../avaliacao-regras";
import {
  ERRO_CICLO_ABERTO, mudancasCanal, mudancasCargos, mudancasPrivacidade, validarCanal, validarCargos, validarPrivacidade, validarQuestionario,
  type ConfigCargos, type Configuracoes, type Mudanca, type QuestionarioVersao, type RegistroConfig, type SecaoConfig,
} from "../configuracoes";
import { ERRO_BLOQUEADO, ERRO_CODIGO, gerarCodigo, normalizarCodigo, type CodigoAtivacao } from "../ativacao";
import { COMENTARIO_MAX, NOME_DIMENSAO, perguntasDe, questionarioAtivo, type Dimensao } from "../questionario";
import { METODOS } from "../http-repo";
import type { JobsRepo, LoginColaboradorResultado, LoginInternoResultado, Salvar } from "../repo";
import {
  CATEGORIAS, CONTRATOS, DESTINOS, STATUS, STATUS_ACAO,
  type Acao, type AcaoInput, type Categoria, type Ciclo, type Colaborador, type ColaboradorInput, type Data, type Denuncia,
  type DenunciaDetalhe, type DenunciaPublica, type DenunciaResumo, type Destino, type EventoAuditoria, type ID, type Lider,
  type MensagemDenuncia, type NotaInterna, type PapelInterno, type ParticipacaoUnidade, type Resumo, type SessaoColaborador,
  type SessaoInterna, type Setor, type StatusAcao, type StatusDenuncia, type Unidade, type Vaga, type VagaPublica,
} from "../types";
import {
  chaveTentativa, confereSenha, COOKIE_COLABORADOR, COOKIE_INTERNO, cookieApagar, cookieSessao, hashCodigoAtivacao, hashSenha, hashToken, hojeBrasil,
  momentoBrasil, novoToken, randomInt, SENHA_MAX, SENHA_MIN, senhaTemporaria, SESSAO_HORAS,
} from "./seguranca";
import { db, ErroBanco, ok } from "./supabase";

/* ---------- Contexto do pedido ---------- */

type ColabSessao = { id: ID; nome: string; unidade_id: ID; setor_id: ID; lider_id: ID | null };
type InternoSessao = { id: ID; nome: string; email: string; papel: PapelInterno };

export type Contexto = {
  /** Cookies recebidos */
  cookies: Map<string, string>;
  /** Set-Cookie a devolver */
  saida: string[];
  colab?: ColabSessao | null;
  interno?: InternoSessao | null;
  cache?: { unidades: Unidade[]; setores: Setor[] };
  /** Endereço de rede (só para o limite de tentativas do código de ativação; vira HMAC, nunca é gravado) */
  endereco?: string;
};

/* ---------- Conferência dos argumentos (vêm da rede) ---------- */

const txt = (v: unknown, max = DESCRICAO_MAX) => (typeof v === "string" ? v.slice(0, max) : "");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uid = (v: unknown): ID | null => (typeof v === "string" && UUID.test(v) ? v : null);
const dataOk = (v: unknown): Data | null => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const lista = (v: unknown, max = 50): string[] => (Array.isArray(v) ? v.slice(0, max).map((x) => txt(x, 500).trim()).filter(Boolean) : []);
const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const SEM_PERMISSAO = { ok: false as const, erro: "Sem permissão para alterar cadastros." };
const SO_RH = { ok: false as const, erro: "Só o RH pode criar, abrir e encerrar ciclos e cadastrar ações." };
const SESSAO_EXPIRADA = { ok: false as const, erro: "Sessão expirada. Entre de novo." };

/* ---------- Mapeamentos (banco → telas) ---------- */

type ColabRow = { id: ID; nome: string; cpf: string | null; unidade_id: ID; setor_id: ID; cargo: string; lider_id: ID | null; ativo: boolean; data_admissao: Data | null; senha_hash?: string | null; senha_definida?: boolean };
const COLAB_COLS = "id, nome, cpf, unidade_id, setor_id, cargo, lider_id, ativo, data_admissao, senha_hash";
/** codigoExpiraEm: validade do código de ativação (codigos_ativacao.expira_em; o hash, o servidor nem lê) */
const paraColaborador = (r: ColabRow, codigoExpiraEm: Data | null = null): Colaborador => ({
  id: r.id, nome: r.nome, cpf: r.cpf, unidadeId: r.unidade_id, setorId: r.setor_id, cargo: r.cargo, liderId: r.lider_id,
  ativo: r.ativo, dataAdmissao: r.data_admissao, senhaDefinida: !!r.senha_hash, codigoExpiraEm: r.senha_hash ? null : codigoExpiraEm,
});

type LiderRow = { id: ID; nome: string; unidade_id: ID; setor_id: ID; cargo: string };
const paraLider = (r: LiderRow): Lider => ({ id: r.id, nome: r.nome, unidadeId: r.unidade_id, setorId: r.setor_id, cargo: r.cargo });

type VagaRow = { id: ID; slug: string; titulo: string; unidade_id: ID; setor_id: ID; contrato: Vaga["contrato"]; jornada: string; descricao: string; requisitos: string[]; beneficios: string[]; email: string; status: Vaga["status"]; criada_em: Data; publicada_em: Data | null; encerrada_em: Data | null };
const paraVaga = (r: VagaRow): Vaga => ({
  id: r.id, slug: r.slug, titulo: r.titulo, unidadeId: r.unidade_id, setorId: r.setor_id, contrato: r.contrato, jornada: r.jornada,
  descricao: r.descricao, requisitos: r.requisitos, beneficios: r.beneficios, email: r.email, status: r.status, criadaEm: r.criada_em,
  publicadaEm: r.publicada_em, encerradaEm: r.encerrada_em,
});

type AcaoRow = { id: ID; titulo: string; dimensao_id: string | null; unidade_id: ID | null; responsavel: string; prazo: Data | null; status: StatusAcao; publicada: boolean };
const paraAcao = (r: AcaoRow): Acao => ({ id: r.id, titulo: r.titulo, dimensaoId: r.dimensao_id, unidadeId: r.unidade_id, responsavel: r.responsavel, prazo: r.prazo, status: r.status, publicada: r.publicada });

type CicloRow = { id: ID; titulo: string; inicio: Data; fim: Data; unidade_ids: ID[]; status: Ciclo["status"]; questionario_versao: number };
const paraCiclo = (r: CicloRow): Ciclo => ({ id: r.id, titulo: r.titulo, inicio: r.inicio, fim: r.fim, unidadeIds: r.unidade_ids, status: r.status, questionarioVersao: r.questionario_versao });
const CICLO_COLS = "id, titulo, inicio, fim, unidade_ids, status, questionario_versao";

type ConfigRow = {
  encarregado_nome: string; encarregado_email: string; guarda_cadastro_anos: number; guarda_avaliacoes_anos: number;
  prazo_retorno_dias: number; prazo_conclusao_dias: number; aviso_versao: string; aviso_versao_em: Data;
};
const paraConfig = (r: ConfigRow): Configuracoes => ({
  encarregadoNome: r.encarregado_nome, encarregadoEmail: r.encarregado_email, guardaCadastroAnos: r.guarda_cadastro_anos,
  guardaAvaliacoesAnos: r.guarda_avaliacoes_anos, prazoRetornoDias: r.prazo_retorno_dias, prazoConclusaoDias: r.prazo_conclusao_dias,
  avisoVersao: r.aviso_versao, avisoVersaoEm: r.aviso_versao_em,
});
const SO_RH_CONFIG = { ok: false as const, erro: "Só o RH pode alterar as configurações." };

type DenunciaRow = {
  id: ID; protocolo: string; senha_hash: string; categoria: Categoria; unidade_id: ID | null; setor_id: ID | null; quando_data: Data | null;
  quando_frequente: boolean; descricao: string; envolvidos: string; testemunhas: string; destino: Destino; status: StatusDenuncia;
  historico: { status: StatusDenuncia; data: Data }[]; identificacao: "anonima" | "identificada"; colaborador_id: ID | null;
  criada_em: Data; primeiro_retorno_em: Data | null; encerrada_em: Data | null; resposta_final: string | null;
};
const paraDenuncia = (r: DenunciaRow): Denuncia => {
  const base = {
    id: r.id, protocolo: r.protocolo, senhaHash: "", categoria: r.categoria, unidadeId: r.unidade_id, setorId: r.setor_id,
    quando: { data: r.quando_data, frequente: r.quando_frequente }, descricao: r.descricao, envolvidos: r.envolvidos, testemunhas: r.testemunhas,
    destino: r.destino, status: r.status, historico: r.historico, criadaEm: r.criada_em, primeiroRetornoEm: r.primeiro_retorno_em,
    encerradaEm: r.encerrada_em, respostaFinal: r.resposta_final,
  };
  return r.colaborador_id ? { ...base, identificacao: "identificada", colaboradorId: r.colaborador_id } : { ...base, identificacao: "anonima", colaboradorId: null };
};

/** O que cada papel pode ver (o banco confere de novo em denuncia_visivel) */
const DESTINOS_DO_PAPEL: Record<PapelInterno, Destino[]> = { rh: ["rh_diretoria", "rh"], diretoria: ["rh_diretoria", "diretoria"] };


/* ---------- Repositório ---------- */

export function criarServidorRepo(ctx: Contexto): JobsRepo {
  /* ----- Listas pequenas (cache do pedido) ----- */
  async function basicos() {
    if (!ctx.cache) {
      const [unidades, setores] = await Promise.all([
        db().from("unidades").select("id, nome").order("nome"),
        db().from("setores").select("id, nome").order("nome"),
      ]);
      ctx.cache = { unidades: ok(unidades) as Unidade[], setores: ok(setores) as Setor[] };
    }
    return ctx.cache;
  }
  const nomeUnidade = async (id: ID | null) => (id ? (await basicos()).unidades.find((u) => u.id === id)?.nome ?? null : null);
  const nomeSetor = async (id: ID | null) => (id ? (await basicos()).setores.find((s) => s.id === id)?.nome ?? null : null);

  /* ----- Sessões ----- */
  async function criarSessao(tipo: "colaborador" | "interno", id: ID) {
    const token = novoToken();
    const agora = new Date();
    // Limpeza das vencidas (sem guardar quando cada uma foi usada)
    ok(await db().from("sessoes").delete().lt("expira_em", agora.toISOString()));
    ok(await db().from("sessoes").insert({
      token_hash: hashToken(token),
      [tipo === "colaborador" ? "colaborador_id" : "usuario_id"]: id,
      expira_em: new Date(agora.getTime() + SESSAO_HORAS * 3600_000).toISOString(),
    }));
    const nome = tipo === "colaborador" ? COOKIE_COLABORADOR : COOKIE_INTERNO;
    ctx.saida.push(cookieSessao(nome, token));
    ctx.cookies.set(nome, token);
    if (tipo === "colaborador") ctx.colab = undefined;
    else ctx.interno = undefined;
  }

  async function encerrarSessao(tipo: "colaborador" | "interno") {
    const nome = tipo === "colaborador" ? COOKIE_COLABORADOR : COOKIE_INTERNO;
    const token = ctx.cookies.get(nome);
    if (token) ok(await db().from("sessoes").delete().eq("token_hash", hashToken(token)));
    ctx.cookies.delete(nome);
    ctx.saida.push(cookieApagar(nome));
    if (tipo === "colaborador") ctx.colab = null;
    else ctx.interno = null;
  }

  /** Sessão válida (não vencida) → id do dono. Cookie inválido: apaga. */
  async function donoDaSessao(nome: string, coluna: "colaborador_id" | "usuario_id"): Promise<ID | null> {
    const token = ctx.cookies.get(nome);
    if (!token || token.length > 100) return null;
    const s = ok(await db().from("sessoes").select(coluna).eq("token_hash", hashToken(token)).gt("expira_em", new Date().toISOString()).maybeSingle()) as Record<string, ID | null> | null;
    if (!s?.[coluna]) {
      ctx.cookies.delete(nome);
      ctx.saida.push(cookieApagar(nome));
      return null;
    }
    return s[coluna];
  }

  async function colab(): Promise<ColabSessao | null> {
    if (ctx.colab !== undefined) return ctx.colab;
    const id = await donoDaSessao(COOKIE_COLABORADOR, "colaborador_id");
    const c = id ? (ok(await db().from("colaboradores").select("id, nome, unidade_id, setor_id, lider_id, ativo, troca_senha").eq("id", id).maybeSingle()) as (ColabSessao & { ativo: boolean; troca_senha: boolean }) | null) : null;
    ctx.colab = c && c.ativo && !c.troca_senha ? { id: c.id, nome: c.nome, unidade_id: c.unidade_id, setor_id: c.setor_id, lider_id: c.lider_id } : null;
    return ctx.colab;
  }

  async function interno(): Promise<InternoSessao | null> {
    if (ctx.interno !== undefined) return ctx.interno;
    const id = await donoDaSessao(COOKIE_INTERNO, "usuario_id");
    const u = id ? (ok(await db().from("usuarios_internos").select("id, nome, email, papel, ativo, troca_senha").eq("id", id).maybeSingle()) as (InternoSessao & { ativo: boolean; troca_senha: boolean }) | null) : null;
    ctx.interno = u && u.ativo && !u.troca_senha ? { id: u.id, nome: u.nome, email: u.email, papel: u.papel } : null;
    return ctx.interno;
  }
  const rh = async () => (await interno())?.papel === "rh";
  const paraSessaoInterna = (u: InternoSessao): SessaoInterna => ({ usuarioId: u.id, nome: u.nome, email: u.email, papel: u.papel });

  /* ----- Limite de tentativas ----- */
  const bloqueado = async (chave: string) => ok(await db().rpc("login_bloqueado", { p_chave: chave })) as boolean;
  const falhou = async (chave: string) => { ok(await db().rpc("login_falhou", { p_chave: chave })); };
  const acertou = async (chave: string) => { ok(await db().rpc("login_acertou", { p_chave: chave })); };

  /* ----- Colaboradores ----- */
  async function colabPorCpf(cpf: string) {
    if (!/^\d{11}$/.test(cpf)) return null;
    return ok(await db().from("colaboradores").select("id, nome, ativo, senha_hash, troca_senha, data_admissao, aviso_privacidade_versao").eq("cpf", cpf).maybeSingle()) as
      { id: ID; nome: string; ativo: boolean; senha_hash: string | null; troca_senha: boolean; data_admissao: Data | null; aviso_privacidade_versao: string | null } | null;
  }

  async function validarColaborador(d: ColaboradorInput, outroId?: ID): Promise<string | null> {
    if (!d.nome) return "Informe o nome.";
    // CPF opcional (quem foi importado sem CPF informa no primeiro acesso); quando existe, válido e único
    if (d.cpf) {
      if (!cpfValido(d.cpf)) return "CPF inválido.";
      const outro = ok(await db().from("colaboradores").select("id").eq("cpf", d.cpf).maybeSingle()) as { id: ID } | null;
      if (outro && outro.id !== outroId) return "Já existe um colaborador com este CPF.";
    }
    if (!(await nomeUnidade(d.unidadeId))) return "Unidade inválida.";
    if (!(await nomeSetor(d.setorId))) return "Setor inválido.";
    if (d.liderId && !(ok(await db().from("lideres").select("id").eq("id", d.liderId).maybeSingle()))) return "Líder inválido.";
    if (!d.cargo) return "Informe o cargo.";
    return null;
  }

  function limparColaborador(v: unknown): ColaboradorInput {
    const d = obj(v);
    return {
      nome: txt(d.nome, 200).trim().replace(/\s+/g, " "),
      cpf: soDigitos(txt(d.cpf, 20)) || null,
      unidadeId: uid(d.unidadeId) ?? "",
      setorId: uid(d.setorId) ?? "",
      cargo: txt(d.cargo, 200).trim(),
      liderId: uid(d.liderId),
      ativo: d.ativo !== false,
      dataAdmissao: dataOk(d.dataAdmissao),
    };
  }

  const colunasColab = (d: ColaboradorInput) => ({
    nome: d.nome, cpf: d.cpf, unidade_id: d.unidadeId, setor_id: d.setorId, cargo: d.cargo, lider_id: d.liderId, ativo: d.ativo, data_admissao: d.dataAdmissao,
  });

  /* ----- Código de ativação ----- */
  const chaveAtivacao = () => chaveTentativa("ativacao", ctx.endereco ?? "");
  const ativacaoBloqueada = async () => ok(await db().rpc("ativacao_bloqueada", { p_chave: chaveAtivacao() })) as boolean;
  const ativacaoFalhou = async () => { ok(await db().rpc("ativacao_falhou", { p_chave: chaveAtivacao() })); };
  const validades = async (ids?: ID[]) => {
    let q = db().from("codigos_ativacao").select("colaborador_id, expira_em");
    if (ids) q = q.in("colaborador_id", ids);
    return new Map((ok(await q) as { colaborador_id: ID; expira_em: Data }[]).map((c) => [c.colaborador_id, c.expira_em]));
  };

  /**
   * Gera códigos para os colaboradores (substitui os anteriores) numa só chamada ao banco, que confere o papel e grava
   * só os hashes. Hash repetido (raríssimo): sorteia de novo. Devolve a lista que o RH vê uma vez.
   */
  async function gerarCodigos(u: InternoSessao, lista: { id: ID; nome: string; setor_id: ID }[]): Promise<CodigoAtivacao[]> {
    for (let tentativa = 0; ; tentativa++) {
      const codigos = lista.map((c) => ({ c, codigo: gerarCodigo(randomInt) }));
      if (new Set(codigos.map((x) => x.codigo)).size !== codigos.length) continue;
      const r = await db().rpc("ativacao_gerar", {
        p_usuario: u.id, p_codigos: codigos.map(({ c, codigo }) => ({ colaborador_id: c.id, codigo_hash: hashCodigoAtivacao(codigo) })),
      });
      if (r.error?.code === "23505" && tentativa < 3) continue;
      const expiraEm = ok(r) as Data;
      return Promise.all(codigos.map(async ({ c, codigo }) => ({ colaboradorId: c.id, nome: c.nome, setor: (await nomeSetor(c.setor_id)) ?? "", codigo, expiraEm })));
    }
  }

  /* ----- Denúncias ----- */
  const DEN_COLS = "id, protocolo, senha_hash, categoria, unidade_id, setor_id, quando_data, quando_frequente, descricao, envolvidos, testemunhas, destino, status, historico, identificacao, colaborador_id, criada_em, primeiro_retorno_em, encerrada_em, resposta_final";

  async function mensagens(denunciaId: ID): Promise<MensagemDenuncia[]> {
    const r = ok(await db().from("mensagens_denuncia").select("id, autor, texto, criada_em").eq("denuncia_id", denunciaId).order("ordem")) as { id: ID; autor: MensagemDenuncia["autor"]; texto: string; criada_em: Data }[];
    return r.map((m) => ({ id: m.id, denunciaId, autor: m.autor, texto: m.texto, criadaEm: m.criada_em }));
  }

  async function paraPublica(d: Denuncia): Promise<DenunciaPublica> {
    return {
      id: d.id, protocolo: d.protocolo, categoria: d.categoria, unidade: await nomeUnidade(d.unidadeId), identificacao: d.identificacao,
      status: d.status, historico: d.historico, criadaEm: d.criadaEm,
      // Sem notas internas e sem auditoria
      mensagens: (await mensagens(d.id)).map(({ autor, texto, criadaEm }) => ({ autor, texto, criadaEm })),
      respostaFinal: d.status === "concluida" ? d.respostaFinal : null,
    };
  }

  async function paraResumo(d: Denuncia): Promise<DenunciaResumo> {
    return {
      id: d.id, protocolo: d.protocolo, categoria: d.categoria, unidade: await nomeUnidade(d.unidadeId), setor: await nomeSetor(d.setorId),
      status: d.status, destino: d.destino, identificacao: d.identificacao, criadaEm: d.criadaEm, primeiroRetornoEm: d.primeiroRetornoEm,
      prazos: calcularPrazos(d, hojeBrasil(), await config()),
    };
  }

  async function paraDetalhe(d: Denuncia): Promise<DenunciaDetalhe> {
    let colaborador: DenunciaDetalhe["colaborador"] = null;
    if (d.identificacao === "identificada") {
      const c = ok(await db().from("colaboradores").select("nome, unidade_id, setor_id").eq("id", d.colaboradorId).maybeSingle()) as { nome: string; unidade_id: ID; setor_id: ID } | null;
      if (c) colaborador = { nome: c.nome, unidade: (await nomeUnidade(c.unidade_id)) ?? "", setor: (await nomeSetor(c.setor_id)) ?? "" };
    }
    const [notas, auditoria] = await Promise.all([
      db().from("notas_denuncia").select("id, autor_nome, texto, em").eq("denuncia_id", d.id).order("em"),
      db().from("auditoria_denuncia").select("id, usuario_nome, papel, acao, detalhe, em").eq("denuncia_id", d.id).order("em"),
    ]);
    return {
      ...(await paraResumo(d)),
      quando: d.quando, descricao: d.descricao, envolvidos: d.envolvidos, testemunhas: d.testemunhas, historico: d.historico, respostaFinal: d.respostaFinal,
      colaborador,
      mensagens: await mensagens(d.id),
      notas: (ok(notas) as { id: ID; autor_nome: string; texto: string; em: string }[]).map((n): NotaInterna => ({ id: n.id, denunciaId: d.id, autorNome: n.autor_nome, texto: n.texto, em: momentoBrasil(n.em) })),
      auditoria: (ok(auditoria) as { id: ID; usuario_nome: string; papel: PapelInterno; acao: EventoAuditoria["acao"]; detalhe: string; em: string }[])
        .map((a): EventoAuditoria => ({ id: a.id, denunciaId: d.id, usuarioNome: a.usuario_nome, papel: a.papel, acao: a.acao, detalhe: a.detalhe, em: momentoBrasil(a.em) })),
    };
  }

  /** Denúncia que a sessão interna pode ver (ou o erro) */
  async function daComissao(id: unknown): Promise<{ u: InternoSessao; d: Denuncia } | { erro: string }> {
    const u = await interno();
    if (!u) return { erro: "Sessão expirada. Entre de novo." };
    const i = uid(id);
    const r = i ? (ok(await db().from("denuncias").select(DEN_COLS).eq("id", i).in("destino", DESTINOS_DO_PAPEL[u.papel]).maybeSingle()) as DenunciaRow | null) : null;
    return r ? { u, d: paraDenuncia(r) } : { erro: "Manifestação não encontrada." };
  }

  async function detalheAtual(id: ID): Promise<DenunciaDetalhe> {
    return paraDetalhe(paraDenuncia(ok(await db().from("denuncias").select(DEN_COLS).eq("id", id).single()) as DenunciaRow));
  }

  /** Protocolo + senha (com limite de tentativas por protocolo) */
  async function porProtocolo(protocolo: unknown, senha: unknown): Promise<Denuncia | null> {
    const p = normalizarProtocolo(txt(protocolo, 40));
    const s = normalizarSenha(txt(senha, 40));
    const chave = chaveTentativa("protocolo", p);
    if (!p || !s || (await bloqueado(chave))) return null;
    const r = /^MRT-\d{4}-\d{6}$/.test(p) ? (ok(await db().from("denuncias").select(DEN_COLS).eq("protocolo", p).maybeSingle()) as DenunciaRow | null) : null;
    if (!(await confereSenha(s, r?.senha_hash))) {
      await falhou(chave);
      return null;
    }
    await acertou(chave);
    return paraDenuncia(r!);
  }

  async function mensagemDenunciante(d: Denuncia, texto: unknown): Promise<boolean> {
    const t = txt(texto, DESCRICAO_MAX + 1).trim();
    if (!t || t.length > DESCRICAO_MAX || ENCERRADOS.includes(d.status)) return false;
    return ok(await db().rpc("denuncia_mensagem_denunciante", { p_denuncia: d.id, p_texto: t })) as boolean;
  }

  /* ----- Avaliações ----- */
  type Agregado = { respondentes: number; perguntas: Record<string, number> } | null;
  const agregado = async (cicloId: ID, f: { unidadeId?: ID | null; setorId?: ID | null; liderId?: ID | null } = {}) =>
    ok(await db().rpc("avaliacao_agregado", { p_ciclo: cicloId, p_unidade: f.unidadeId ?? null, p_setor: f.setorId ?? null, p_lider: f.liderId ?? null })) as Agregado;

  const ciclos = async () => (ok(await db().from("ciclos").select(CICLO_COLS)) as CicloRow[]).map(paraCiclo);
  const cicloPorId = async (id: unknown) => {
    const i = uid(id);
    const r = i ? (ok(await db().from("ciclos").select(CICLO_COLS).eq("id", i).maybeSingle()) as CicloRow | null) : null;
    return r ? paraCiclo(r) : null;
  };

  async function mudarCiclo(id: unknown, muda: (c: Ciclo) => Promise<Partial<CicloRow> | string>): Promise<Salvar<Ciclo>> {
    if (!(await rh())) return SO_RH;
    const atual = await cicloPorId(id);
    if (!atual) return { ok: false, erro: "Ciclo não encontrado." };
    const r = await muda(atual);
    if (typeof r === "string") return { ok: false, erro: r };
    const res = await db().from("ciclos").update(r).eq("id", atual.id).eq("status", atual.status).select(CICLO_COLS).maybeSingle();
    if (res.error?.code === "23505") return { ok: false, erro: "Já existe um ciclo aberto. Encerre-o antes de abrir outro." };
    const novo = ok(res) as CicloRow | null;
    return novo ? { ok: true, valor: paraCiclo(novo) } : { ok: false, erro: "O ciclo mudou enquanto você editava. Atualize a página." };
  }

  /* ----- Configurações e questionário ----- */
  let configCache: Configuracoes | undefined;
  async function config(): Promise<Configuracoes> {
    configCache ??= paraConfig(ok(await db().from("configuracoes").select("*").eq("id", 1).single()) as ConfigRow);
    return configCache;
  }
  async function cargosConfig(): Promise<ConfigCargos> {
    const r = ok(await db().from("configuracoes").select("cargos_setores, setor_padrao_id").eq("id", 1).single()) as { cargos_setores: { termo: string; setor_id: ID }[]; setor_padrao_id: ID };
    return { regras: r.cargos_setores.map((x) => ({ termo: x.termo, setorId: x.setor_id })), setorPadraoId: r.setor_padrao_id };
  }
  async function questionarioAtual(): Promise<QuestionarioVersao> {
    const r = ok(await db().from("questionario_versoes").select("versao, dimensoes, criada_em").order("versao", { ascending: false }).limit(1).single()) as { versao: number; dimensoes: Dimensao[]; criada_em: string };
    return { versao: r.versao, dimensoes: r.dimensoes, criadaEm: r.criada_em };
  }
  const dimsCache = new Map<number, Dimensao[]>();
  /** Questionário de uma versão (o de cada ciclo): os resultados do ciclo são calculados com ele */
  async function dimsDaVersao(versao: number): Promise<Dimensao[]> {
    if (!dimsCache.has(versao)) dimsCache.set(versao, (ok(await db().from("questionario_versoes").select("dimensoes").eq("versao", versao).single()) as { dimensoes: Dimensao[] }).dimensoes);
    return dimsCache.get(versao)!;
  }
  const cienciaAviso = (versao: string) => ({ aviso_privacidade_versao: versao, aviso_privacidade_ciencia_em: hojeBrasil() });

  /* ----- Vagas ----- */
  const VAGA_COLS = "id, slug, titulo, unidade_id, setor_id, contrato, jornada, descricao, requisitos, beneficios, email, status, criada_em, publicada_em, encerrada_em";

  async function paraVagaPublica(v: Vaga): Promise<VagaPublica> {
    return {
      slug: v.slug, titulo: v.titulo, contrato: v.contrato, jornada: v.jornada, descricao: v.descricao, requisitos: v.requisitos, beneficios: v.beneficios,
      email: v.email, publicadaEm: v.publicadaEm, encerradaEm: v.encerradaEm, unidade: (await nomeUnidade(v.unidadeId)) ?? "", setor: (await nomeSetor(v.setorId)) ?? "",
      status: v.status === "encerrada" ? "encerrada" : "publicada",
    };
  }

  async function mudarVaga(id: unknown, muda: (v: Vaga) => Record<string, unknown> | string): Promise<Salvar<Vaga>> {
    if (!(await rh())) return { ok: false, erro: "Só o RH pode alterar vagas." };
    const i = uid(id);
    const r = i ? (ok(await db().from("vagas").select(VAGA_COLS).eq("id", i).maybeSingle()) as VagaRow | null) : null;
    if (!r) return { ok: false, erro: "Vaga não encontrada." };
    const atual = paraVaga(r);
    const m = muda(atual);
    if (typeof m === "string") return { ok: false, erro: m };
    const novo = ok(await db().from("vagas").update(m).eq("id", atual.id).eq("status", atual.status).select(VAGA_COLS).maybeSingle()) as VagaRow | null;
    return novo ? { ok: true, valor: paraVaga(novo) } : { ok: false, erro: "A vaga mudou enquanto você editava. Atualize a página." };
  }

  async function slugLivre(titulo: string, unidade: string): Promise<string> {
    const base = normalizar(`${titulo} ${unidade}`).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/, "") || "vaga";
    const usados = new Set((ok(await db().from("vagas").select("slug").like("slug", `${base}%`)) as { slug: string }[]).map((v) => v.slug));
    let slug = base;
    for (let i = 2; usados.has(slug); i++) slug = `${base}-${i}`;
    return slug;
  }

  /* ----- Senhas ----- */
  const senhaNovaValida = (s: string) => s.length >= SENHA_MIN && s.length <= SENHA_MAX;

  const repo: JobsRepo = {
    /* ===== Colaborador ===== */

    async loginColaborador(cpfArg, senhaArg, avisoArg): Promise<LoginColaboradorResultado> {
      const cpf = soDigitos(txt(cpfArg, 20));
      const senha = txt(senhaArg, SENHA_MAX);
      const chave = chaveTentativa("cpf", cpf);
      if (await bloqueado(chave)) return { ok: false, motivo: "invalido" };
      const c = await colabPorCpf(cpf);
      if (c && c.ativo && !c.senha_hash) return { ok: false, motivo: "primeiro_acesso" };
      if (!c || !c.ativo || !(await confereSenha(senha, c?.senha_hash))) {
        await falhou(chave);
        return { ok: false, motivo: "invalido" };
      }
      await acertou(chave);
      const versao = (await config()).avisoVersao;
      const avisoPendente = c.aviso_privacidade_versao !== versao;
      if (c.troca_senha) return { ok: false, motivo: "trocar_senha", avisoPendente };
      // Aviso de Privacidade mudou desde a última ciência: a sessão só é criada com a ciência da versão atual
      if (avisoPendente) {
        if (avisoArg !== versao) return { ok: false, motivo: "aviso_privacidade", versao };
        ok(await db().from("colaboradores").update(cienciaAviso(versao)).eq("id", c.id));
      }
      await criarSessao("colaborador", c.id);
      return { ok: true, sessao: { colaboradorId: c.id, nome: c.nome } };
    },

    async conferirCodigoAtivacao(codigoArg) {
      if (await ativacaoBloqueada()) return { ok: false, motivo: "bloqueado" };
      const codigo = normalizarCodigo(txt(codigoArg, 40));
      const nome = codigo ? (ok(await db().rpc("ativacao_conferir", { p_hash: hashCodigoAtivacao(codigo) })) as string | null) : null;
      if (!nome) {
        await ativacaoFalhou();
        return { ok: false, motivo: (await ativacaoBloqueada()) ? "bloqueado" : "invalido" };
      }
      // Acerto não zera o contador: senão, quem tem um código válido poderia alternar com tentativas
      return { ok: true, nome };
    },

    async ativarConta(dadosArg) {
      const d = obj(dadosArg);
      if (await ativacaoBloqueada()) return { ok: false, erro: ERRO_BLOQUEADO };
      const codigo = normalizarCodigo(txt(d.codigo, 40));
      if (!codigo) { await ativacaoFalhou(); return { ok: false, erro: ERRO_CODIGO }; }
      const cpf = soDigitos(txt(d.cpf, 20));
      const senha = txt(d.senha, SENHA_MAX + 1);
      if (!cpfValido(cpf)) return { ok: false, erro: "CPF inválido. Confira os números." };
      if (!senhaNovaValida(senha)) return { ok: false, erro: `A senha precisa ter de ${SENHA_MIN} a ${SENHA_MAX} caracteres.` };
      const hash = hashCodigoAtivacao(codigo);
      // Confere antes do argon2 (que é lento de propósito): código errado não gasta o servidor
      if (!(ok(await db().rpc("ativacao_conferir", { p_hash: hash })) as string | null)) { await ativacaoFalhou(); return { ok: false, erro: ERRO_CODIGO }; }
      // O banco confere tudo de novo e grava CPF, senha e ciência do aviso, e apaga o código, na mesma transação
      const r = await db().rpc("ativacao_concluir", { p_hash: hash, p_cpf: cpf, p_senha_hash: await hashSenha(senha), p_aviso_versao: txt(d.avisoVersao, 20) });
      const motivo = r.error?.message;
      if (motivo === "codigo") { await ativacaoFalhou(); return { ok: false, erro: ERRO_CODIGO }; }
      if (motivo === "cpf_diferente") { await ativacaoFalhou(); return { ok: false, erro: "Este CPF não confere com o seu cadastro. Fale com o RH." }; }
      if (motivo === "cpf_duplicado" || r.error?.code === "23505") { await ativacaoFalhou(); return { ok: false, erro: "Já existe um cadastro com este CPF. Fale com o RH." }; }
      if (motivo === "aviso") { configCache = undefined; return { ok: false, erro: "O Aviso de Privacidade foi atualizado. Recarregue a página e confirme a leitura." }; }
      const id = ok(r) as ID;
      const c = ok(await db().from("colaboradores").select("id, nome").eq("id", id).single()) as { id: ID; nome: string };
      await criarSessao("colaborador", c.id);
      return { ok: true, sessao: { colaboradorId: c.id, nome: c.nome } };
    },

    async trocarSenhaColaborador(cpfArg, atualArg, novaArg, avisoArg) {
      const cpf = soDigitos(txt(cpfArg, 20));
      const atual = txt(atualArg, SENHA_MAX);
      const nova = txt(novaArg, SENHA_MAX + 1);
      const chave = chaveTentativa("cpf", cpf);
      if (await bloqueado(chave)) return { ok: false };
      const c = await colabPorCpf(cpf);
      if (!c || !c.ativo || !(await confereSenha(atual, c?.senha_hash))) {
        await falhou(chave);
        return { ok: false };
      }
      if (!senhaNovaValida(nova) || nova === atual) return { ok: false };
      // Com o Aviso de Privacidade pendente, a troca também exige (e registra) a ciência
      const versao = (await config()).avisoVersao;
      const avisoPendente = c.aviso_privacidade_versao !== versao;
      if (avisoPendente && avisoArg !== versao) return { ok: false };
      ok(await db().from("colaboradores").update({ senha_hash: await hashSenha(nova), troca_senha: false, ...(avisoPendente ? cienciaAviso(versao) : {}) }).eq("id", c.id));
      await acertou(chave);
      await criarSessao("colaborador", c.id);
      return { ok: true, sessao: { colaboradorId: c.id, nome: c.nome } };
    },

    async sessaoColaborador(): Promise<SessaoColaborador | null> {
      const c = await colab();
      return c ? { colaboradorId: c.id, nome: c.nome } : null;
    },

    async meuPerfil() {
      const s = await colab();
      if (!s) return null;
      const c = ok(await db().from("colaboradores").select("cargo").eq("id", s.id).single()) as { cargo: string };
      return { id: s.id, nome: s.nome, cargo: c.cargo, unidade: (await nomeUnidade(s.unidade_id)) ?? "", setor: (await nomeSetor(s.setor_id)) ?? "" };
    },

    async sairColaborador() {
      await encerrarSessao("colaborador");
    },

    /* ===== Usuários internos ===== */

    async loginInterno(emailArg, senhaArg): Promise<LoginInternoResultado> {
      const email = txt(emailArg, 200).trim().toLowerCase();
      const senha = txt(senhaArg, SENHA_MAX);
      const chave = chaveTentativa("email", email);
      if (!email || (await bloqueado(chave))) return null;
      const u = ok(await db().from("usuarios_internos").select("id, nome, email, papel, senha_hash, troca_senha, ativo").eq("email", email).maybeSingle()) as
        (InternoSessao & { senha_hash: string; troca_senha: boolean; ativo: boolean }) | null;
      if (!u || !u.ativo || !(await confereSenha(senha, u?.senha_hash))) {
        await falhou(chave);
        return null;
      }
      await acertou(chave);
      if (u.troca_senha) return { trocarSenha: true };
      await criarSessao("interno", u.id);
      return paraSessaoInterna(u);
    },

    async trocarSenhaInterna(emailArg, atualArg, novaArg) {
      const email = txt(emailArg, 200).trim().toLowerCase();
      const atual = txt(atualArg, SENHA_MAX);
      const nova = txt(novaArg, SENHA_MAX + 1);
      const chave = chaveTentativa("email", email);
      if (!email || (await bloqueado(chave))) return null;
      const u = ok(await db().from("usuarios_internos").select("id, nome, email, papel, senha_hash, ativo").eq("email", email).maybeSingle()) as
        (InternoSessao & { senha_hash: string; ativo: boolean }) | null;
      if (!u || !u.ativo || !(await confereSenha(atual, u?.senha_hash))) {
        await falhou(chave);
        return null;
      }
      if (!senhaNovaValida(nova) || nova === atual) return null;
      ok(await db().from("usuarios_internos").update({ senha_hash: await hashSenha(nova), troca_senha: false }).eq("id", u.id));
      await acertou(chave);
      await criarSessao("interno", u.id);
      return paraSessaoInterna(u);
    },

    async sessaoInterna() {
      const u = await interno();
      return u ? paraSessaoInterna(u) : null;
    },

    async sairInterno() {
      await encerrarSessao("interno");
    },

    /* ===== Cadastros ===== */

    async listarUnidades() {
      return (await basicos()).unidades;
    },

    async listarSetores() {
      return (await basicos()).setores;
    },

    async listarLideres() {
      if (!(await interno())) return [];
      return (ok(await db().from("lideres").select("id, nome, unidade_id, setor_id, cargo").order("nome")) as LiderRow[]).map(paraLider);
    },

    async salvarLider(dados): Promise<Salvar<Lider>> {
      if (!(await rh())) return SEM_PERMISSAO;
      const d = obj(dados);
      const id = d.id === undefined || d.id === null ? null : uid(d.id);
      const v = { nome: txt(d.nome, 200).trim(), unidade_id: uid(d.unidadeId), setor_id: uid(d.setorId), cargo: txt(d.cargo, 200).trim() };
      if (!v.nome) return { ok: false, erro: "Informe o nome do líder." };
      if (!(await nomeUnidade(v.unidade_id))) return { ok: false, erro: "Unidade inválida." };
      if (!(await nomeSetor(v.setor_id))) return { ok: false, erro: "Setor inválido." };
      if (d.id !== undefined && d.id !== null && !id) return { ok: false, erro: "Líder não encontrado." };
      const q = id ? db().from("lideres").update(v).eq("id", id) : db().from("lideres").insert(v);
      const r = ok(await q.select("id, nome, unidade_id, setor_id, cargo").maybeSingle()) as LiderRow | null;
      return r ? { ok: true, valor: paraLider(r) } : { ok: false, erro: "Líder não encontrado." };
    },

    async listarColaboradores(filtroArg) {
      if (!(await interno())) return [];
      const filtro = obj(filtroArg);
      let q = db().from("colaboradores").select(COLAB_COLS);
      const u = uid(filtro.unidadeId), s = uid(filtro.setorId), l = filtro.liderId === "sem" ? "sem" : uid(filtro.liderId);
      if (u) q = q.eq("unidade_id", u);
      if (s) q = q.eq("setor_id", s);
      if (l === "sem") q = q.is("lider_id", null);
      else if (l) q = q.eq("lider_id", l);
      const [res, codigos] = await Promise.all([q, validades()]);
      const rows = (ok(res) as ColabRow[]).map((r) => paraColaborador(r, codigos.get(r.id) ?? null));
      const busca = normalizar(txt(filtro.busca, 200));
      const buscaCpf = soDigitos(txt(filtro.busca, 200));
      return rows
        .filter((c) => !busca || normalizar(c.nome).includes(busca) || normalizar(c.cargo).includes(busca) || (buscaCpf.length >= 3 && !!c.cpf?.includes(buscaCpf)))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    },

    async salvarColaborador(dados): Promise<Salvar<Colaborador>> {
      if (!(await rh())) return SEM_PERMISSAO;
      const bruto = obj(dados);
      const id = bruto.id === undefined || bruto.id === null || bruto.id === "" ? null : uid(bruto.id);
      if (bruto.id && !id) return { ok: false, erro: "Colaborador não encontrado." };
      const d = limparColaborador(bruto);
      const erro = await validarColaborador(d, id ?? undefined);
      if (erro) return { ok: false, erro };
      // Quem já ativou o acesso entra com o CPF: não fica sem ele
      if (id && !d.cpf) {
        const atual = ok(await db().from("colaboradores").select("senha_hash").eq("id", id).maybeSingle()) as { senha_hash: string | null } | null;
        if (atual?.senha_hash) return { ok: false, erro: "Quem já ativou o acesso precisa ter CPF." };
      }
      const q = id ? db().from("colaboradores").update(colunasColab(d)).eq("id", id) : db().from("colaboradores").insert(colunasColab(d));
      const res = await q.select(COLAB_COLS).maybeSingle();
      if (res.error?.code === "23505") return { ok: false, erro: "Já existe um colaborador com este CPF." };
      const r = ok(res) as ColabRow | null;
      return r ? { ok: true, valor: paraColaborador(r, (await validades([r.id])).get(r.id) ?? null) } : { ok: false, erro: "Colaborador não encontrado." };
    },

    async definirAtivo(idArg, ativo): Promise<Salvar<Colaborador>> {
      if (!(await rh())) return SEM_PERMISSAO;
      const id = uid(idArg);
      const r = id ? (ok(await db().from("colaboradores").update({ ativo: ativo === true }).eq("id", id).select(COLAB_COLS).maybeSingle()) as ColabRow | null) : null;
      if (!r) return { ok: false, erro: "Colaborador não encontrado." };
      // Desativado: as sessões deixam de valer
      if (!r.ativo) ok(await db().from("sessoes").delete().eq("colaborador_id", r.id));
      return { ok: true, valor: paraColaborador(r) };
    },

    async redefinirSenhaColaborador(idArg) {
      if (!(await rh())) return SEM_PERMISSAO;
      const id = uid(idArg);
      const senha = senhaTemporaria();
      const r = id ? (ok(await db().from("colaboradores").update({ senha_hash: await hashSenha(senha), troca_senha: true }).eq("id", id).eq("ativo", true).select("id")) as { id: ID }[]) : [];
      if (!r.length) return { ok: false, erro: "Colaborador não encontrado ou inativo." };
      ok(await db().from("sessoes").delete().eq("colaborador_id", id));
      return { ok: true, valor: { senhaTemporaria: senha } };
    },

    async importarColaboradores(linhas) {
      const entrada = Array.isArray(linhas) ? linhas.slice(0, 2000) : [];
      const u = await interno();
      if (u?.papel !== "rh") return { importados: 0, erros: entrada.map((_, i) => ({ linha: i + 1, erro: SEM_PERMISSAO.erro })), codigos: [] };
      const { unidades, setores } = await basicos();
      const lideres = new Set((ok(await db().from("lideres").select("id")) as { id: ID }[]).map((l) => l.id));
      const cpfs = new Set((ok(await db().from("colaboradores").select("cpf").not("cpf", "is", null)) as { cpf: string }[]).map((c) => c.cpf));
      const novos: ReturnType<typeof colunasColab>[] = [];
      const erros: { linha: number; erro: string }[] = [];
      for (const [i, linha] of entrada.entries()) {
        const d = limparColaborador(linha);
        const erro = !d.nome ? "Informe o nome."
          : d.cpf && !cpfValido(d.cpf) ? "CPF inválido."
          : d.cpf && cpfs.has(d.cpf) ? "Já existe um colaborador com este CPF."
          : !d.dataAdmissao ? "Informe a data de admissão."
          : !unidades.some((x) => x.id === d.unidadeId) ? "Unidade inválida."
          : !setores.some((s) => s.id === d.setorId) ? "Setor inválido."
          : d.liderId && !lideres.has(d.liderId) ? "Líder inválido."
          : !d.cargo ? "Informe o cargo." : null;
        if (erro) { erros.push({ linha: i + 1, erro }); continue; }
        if (d.cpf) cpfs.add(d.cpf);
        novos.push(colunasColab({ ...d, ativo: true }));
      }
      if (!novos.length) return { importados: 0, erros, codigos: [] };
      const criados = ok(await db().from("colaboradores").insert(novos).select("id, nome, setor_id")) as { id: ID; nome: string; setor_id: ID }[];
      // Um código para cada importado: a lista volta só nesta resposta; no banco, só o hash
      const codigos = await gerarCodigos(u, criados);
      return { importados: criados.length, erros, codigos };
    },

    async gerarCodigoAtivacao(idArg) {
      const u = await interno();
      if (u?.papel !== "rh") return SEM_PERMISSAO;
      const id = uid(idArg);
      const c = id ? (ok(await db().from("colaboradores").select("id, nome, setor_id, ativo, senha_hash").eq("id", id).maybeSingle()) as { id: ID; nome: string; setor_id: ID; ativo: boolean; senha_hash: string | null } | null) : null;
      if (!c) return { ok: false, erro: "Colaborador não encontrado." };
      if (!c.ativo || c.senha_hash) return { ok: false, erro: "Só para colaborador ativo que ainda não ativou o acesso." };
      return { ok: true, valor: (await gerarCodigos(u, [c]))[0] };
    },

    async resumo(): Promise<Resumo> {
      const u = await interno();
      const { unidades } = await basicos();
      const vazio = Object.fromEntries(Object.keys(STATUS).map((s) => [s, 0])) as Record<StatusDenuncia, number>;
      if (!u) {
        return {
          colaboradoresAtivos: 0, colaboradoresInativos: 0, primeirosAcessosPendentes: 0, lideres: 0,
          porUnidade: unidades.map((x) => ({ unidade: x.nome, ativos: 0, pendentes: 0 })), denunciasPorStatus: vazio, denunciasAtrasadas: 0,
          avaliacaoAberta: null, vagasPublicadas: 0, ultimoEncerrado: null,
        };
      }
      const [colabs, lideres, dens, vagas, todosCiclos] = await Promise.all([
        db().from("colaboradores").select("id, unidade_id, ativo, senha_hash"),
        db().from("lideres").select("id", { count: "exact", head: true }),
        db().from("denuncias").select("status, criada_em, primeiro_retorno_em, encerrada_em").in("destino", DESTINOS_DO_PAPEL[u.papel]),
        db().from("vagas").select("id", { count: "exact", head: true }).eq("status", "publicada"),
        ciclos(),
      ]);
      const lista = ok(colabs) as { id: ID; unidade_id: ID; ativo: boolean; senha_hash: string | null }[];
      const ativos = lista.filter((c) => c.ativo);
      const minhas = ok(dens) as { status: StatusDenuncia; criada_em: Data; primeiro_retorno_em: Data | null; encerrada_em: Data | null }[];
      const hoje = hojeBrasil();
      const prazos = await config();

      let avaliacaoAberta: Resumo["avaliacaoAberta"] = null;
      const aberto = todosCiclos.find((c) => c.status === "aberto");
      if (aberto) {
        const quem = new Set((ok(await db().from("participacoes").select("colaborador_id").eq("ciclo_id", aberto.id)) as { colaborador_id: ID }[]).map((p) => p.colaborador_id));
        const todos = ativos.filter((c) => aberto.unidadeIds.includes(c.unidade_id));
        avaliacaoAberta = { titulo: aberto.titulo, percentual: todos.length ? Math.round((todos.filter((c) => quem.has(c.id)).length / todos.length) * 100) : 0 };
      }
      let ultimoEncerrado: Resumo["ultimoEncerrado"] = null;
      const enc = todosCiclos.filter((c) => c.status === "encerrado").sort((a, b) => b.fim.localeCompare(a.fim))[0];
      if (enc) {
        const a = await agregado(enc.id);
        const dims = await dimsDaVersao(enc.questionarioVersao);
        ultimoEncerrado = { titulo: enc.titulo, dimensoesAlto: a ? notasDeMedias(a.perguntas, dims).filter((d) => d.risco === "alto").map((d) => d.nome) : [] };
      }
      return {
        colaboradoresAtivos: ativos.length,
        colaboradoresInativos: lista.length - ativos.length,
        primeirosAcessosPendentes: ativos.filter((c) => !c.senha_hash).length,
        lideres: lideres.count ?? 0,
        porUnidade: unidades.map((x) => {
          const daUnidade = ativos.filter((c) => c.unidade_id === x.id);
          return { unidade: x.nome, ativos: daUnidade.length, pendentes: daUnidade.filter((c) => !c.senha_hash).length };
        }),
        denunciasPorStatus: Object.fromEntries((Object.keys(STATUS) as StatusDenuncia[]).map((st) => [st, minhas.filter((d) => d.status === st).length])) as Record<StatusDenuncia, number>,
        denunciasAtrasadas: minhas.filter((d) => calcularPrazos({ criadaEm: d.criada_em, primeiroRetornoEm: d.primeiro_retorno_em, encerradaEm: d.encerrada_em, status: d.status }, hoje, prazos).atrasada).length,
        avaliacaoAberta,
        vagasPublicadas: vagas.count ?? 0,
        ultimoEncerrado,
      };
    },

    /* ===== Canal de Ética: denunciante ===== */

    async criarDenuncia(dadosArg) {
      const dados = obj(dadosArg);
      const categoria = txt(dados.categoria, 50) as Categoria;
      const destino = txt(dados.destino, 50) as Destino;
      const descricao = txt(dados.descricao, DESCRICAO_MAX + 1).trim();
      if (!(categoria in CATEGORIAS) || !(destino in DESTINOS)) throw new Error("Dados inválidos.");
      if (descricao.length < DESCRICAO_MIN || descricao.length > DESCRICAO_MAX) throw new Error("Descrição fora do tamanho permitido.");
      const quando = obj(dados.quando);
      const frequente = quando.frequente === true;
      let colaboradorId: ID | null = null;
      if (dados.identificacao === "identificada") {
        // Identificada: o colaborador vem da sessão, nunca de um campo do formulário
        const c = await colab();
        if (!c) throw new Error("Para se identificar, entre com seu CPF e senha.");
        colaboradorId = c.id;
      }
      // Anônima: a sessão nem é consultada; só a data, nada de IP ou navegador
      const senha = gerarSenhaAcompanhamento();
      const criadaEm = hojeBrasil();
      const unidadeId = uid(dados.unidadeId);
      const setorId = uid(dados.setorId);
      const linha = {
        senha_hash: await hashSenha(senha), categoria,
        unidade_id: (await nomeUnidade(unidadeId)) ? unidadeId : null,
        setor_id: (await nomeSetor(setorId)) ? setorId : null,
        quando_data: frequente ? null : dataOk(quando.data), quando_frequente: frequente,
        descricao, envolvidos: txt(dados.envolvidos, 2000).trim(), testemunhas: txt(dados.testemunhas, 2000).trim(), destino,
        status: "recebida", historico: [{ status: "recebida", data: criadaEm }], criada_em: criadaEm,
        identificacao: colaboradorId ? "identificada" : "anonima", colaborador_id: colaboradorId,
      };
      const ano = criadaEm.slice(0, 4);
      for (let tentativa = 0; tentativa < 10; tentativa++) {
        const protocolo = `MRT-${ano}-${String(randomInt(1_000_000)).padStart(6, "0")}`;
        const r = await db().from("denuncias").insert({ ...linha, protocolo });
        if (!r.error) return { protocolo, senha, criadaEm };
        if (r.error.code !== "23505") throw new ErroBanco(r.error.code ?? "", r.error.message);
      }
      throw new Error("Não foi possível registrar agora. Tente de novo.");
    },

    async acompanharDenuncia(protocolo, senha) {
      const d = await porProtocolo(protocolo, senha);
      return d ? paraPublica(d) : null;
    },

    async responderComoDenunciante(protocolo, senha, texto) {
      const d = await porProtocolo(protocolo, senha);
      return d ? mensagemDenunciante(d, texto) : false;
    },

    async minhasDenuncias() {
      const c = await colab();
      if (!c) return [];
      const rows = ok(await db().from("denuncias").select(DEN_COLS).eq("identificacao", "identificada").eq("colaborador_id", c.id).order("criada_em", { ascending: false })) as DenunciaRow[];
      return Promise.all(rows.map((r) => paraPublica(paraDenuncia(r))));
    },

    async responderMinhaDenuncia(idArg, texto) {
      const c = await colab();
      const id = uid(idArg);
      if (!c || !id) return false;
      const r = ok(await db().from("denuncias").select(DEN_COLS).eq("id", id).eq("identificacao", "identificada").eq("colaborador_id", c.id).maybeSingle()) as DenunciaRow | null;
      return r ? mensagemDenunciante(paraDenuncia(r), texto) : false;
    },

    /* ===== Canal de Ética: comissão ===== */

    async listarDenuncias(filtroArg) {
      const u = await interno();
      if (!u) return [];
      const f = obj(filtroArg);
      let q = db().from("denuncias").select(DEN_COLS).in("destino", DESTINOS_DO_PAPEL[u.papel]);
      if (typeof f.status === "string" && f.status in STATUS) q = q.eq("status", f.status);
      if (typeof f.categoria === "string" && f.categoria in CATEGORIAS) q = q.eq("categoria", f.categoria);
      if (uid(f.unidadeId)) q = q.eq("unidade_id", uid(f.unidadeId)!);
      if (dataOk(f.de)) q = q.gte("criada_em", dataOk(f.de)!);
      if (dataOk(f.ate)) q = q.lte("criada_em", dataOk(f.ate)!);
      const rows = ok(await q.order("criada_em", { ascending: false })) as DenunciaRow[];
      return Promise.all(rows.map((r) => paraResumo(paraDenuncia(r))));
    },

    async abrirDenuncia(id) {
      const r = await daComissao(id);
      if ("erro" in r) return null;
      // Auditoria: quem abriu (uma vez a cada 30 minutos por pessoa)
      if (!(ok(await db().rpc("denuncia_registrar_abertura", { p_denuncia: r.d.id, p_usuario: r.u.id })) as boolean)) return null;
      return paraDetalhe(r.d);
    },

    async mudarStatus(id, statusArg, justificativaArg, respostaFinalArg) {
      const r = await daComissao(id);
      if ("erro" in r) return { ok: false, erro: r.erro };
      const { u, d } = r;
      const status = txt(statusArg, 30) as StatusDenuncia;
      const j = txt(justificativaArg, 2000).trim();
      if (!(status in STATUS)) return { ok: false, erro: "Status inválido." };
      if (ENCERRADOS.includes(d.status)) return { ok: false, erro: "Esta manifestação já foi encerrada." };
      if (status === d.status) return { ok: false, erro: "Escolha um status diferente do atual." };
      if (!j) return { ok: false, erro: "A justificativa é obrigatória." };
      const resposta = txt(respostaFinalArg, DESCRICAO_MAX).trim();
      if (status === "concluida" && !resposta) return { ok: false, erro: "Escreva a resposta final ao denunciante." };
      const feito = ok(await db().rpc("denuncia_mudar_status", {
        p_denuncia: d.id, p_usuario: u.id, p_de: d.status, p_para: status, p_resposta_final: status === "concluida" ? resposta : null,
        p_detalhe: `De ${STATUS[d.status]} para ${STATUS[status]}. Justificativa: ${j}`,
      })) as boolean;
      if (!feito) return { ok: false, erro: "A manifestação mudou enquanto você editava. Atualize a página." };
      return { ok: true, valor: await detalheAtual(d.id) };
    },

    async enviarMensagemComissao(id, texto) {
      const r = await daComissao(id);
      if ("erro" in r) return { ok: false, erro: r.erro };
      const t = txt(texto, DESCRICAO_MAX).trim();
      if (!t) return { ok: false, erro: "Escreva a mensagem." };
      if (ENCERRADOS.includes(r.d.status)) return { ok: false, erro: "Esta manifestação já foi encerrada." };
      const feito = ok(await db().rpc("denuncia_mensagem_comissao", { p_denuncia: r.d.id, p_usuario: r.u.id, p_texto: t })) as boolean;
      if (!feito) return { ok: false, erro: "Esta manifestação já foi encerrada." };
      return { ok: true, valor: await detalheAtual(r.d.id) };
    },

    async adicionarNotaInterna(id, texto) {
      const r = await daComissao(id);
      if ("erro" in r) return { ok: false, erro: r.erro };
      const t = txt(texto, DESCRICAO_MAX).trim();
      if (!t) return { ok: false, erro: "Escreva a nota." };
      ok(await db().rpc("denuncia_nota_interna", { p_denuncia: r.d.id, p_usuario: r.u.id, p_texto: t }));
      return { ok: true, valor: await detalheAtual(r.d.id) };
    },

    /* ===== Avaliações ===== */

    async minhaAvaliacao() {
      const c = await colab();
      if (!c) return null;
      const ciclo = (await ciclos()).find((x) => x.status === "aberto" && x.unidadeIds.includes(c.unidade_id));
      if (!ciclo) return null;
      const p = ok(await db().from("participacoes").select("data").eq("ciclo_id", ciclo.id).eq("colaborador_id", c.id).maybeSingle()) as { data: Data } | null;
      return { ciclo: { id: ciclo.id, titulo: ciclo.titulo, fim: ciclo.fim }, respondidaEm: p?.data ?? null, dimensoes: questionarioAtivo(await dimsDaVersao(ciclo.questionarioVersao)) };
    },

    async responderAvaliacao(cicloIdArg, respostasArg, comentarioArg) {
      const c = await colab();
      if (!c) return SESSAO_EXPIRADA;
      const cicloId = uid(cicloIdArg);
      if (!cicloId) return { ok: false, erro: "Esta avaliação não está aberta para você." };
      const ciclo = await cicloPorId(cicloId);
      if (!ciclo) return { ok: false, erro: "Esta avaliação não está aberta para você." };
      const respostas = obj(respostasArg);
      // Só as perguntas ativas na versão do questionário do ciclo (nada além disso vai para o banco)
      const perguntas = perguntasDe(questionarioAtivo(await dimsDaVersao(ciclo.questionarioVersao)));
      if (perguntas.some((p) => ![1, 2, 3, 4, 5].includes(respostas[p.id] as number))) return { ok: false, erro: "Responda todas as perguntas." };
      const valores = Object.fromEntries(perguntas.map((p) => [p.id, respostas[p.id] as number]));
      const res = await db().rpc("avaliacao_responder", { p_ciclo: cicloId, p_colaborador: c.id, p_respostas: valores, p_comentario: txt(comentarioArg, COMENTARIO_MAX).trim() });
      if (res.error) {
        const m = res.error.message;
        if (m === "ja_respondeu") return { ok: false, erro: "Você já respondeu esta avaliação." };
        if (m === "fechado") return { ok: false, erro: "Esta avaliação não está aberta para você." };
        if (m === "sessao") return SESSAO_EXPIRADA;
        throw new ErroBanco(res.error.code ?? "", m);
      }
      return { ok: true, valor: { data: res.data as Data } };
    },

    async listarCiclos() {
      if (!(await interno())) return [];
      return (await ciclos()).sort((a, b) => b.inicio.localeCompare(a.inicio));
    },

    async criarCiclo(dadosArg) {
      if (!(await rh())) return SO_RH;
      const dados = obj(dadosArg);
      const titulo = txt(dados.titulo, 200).trim();
      if (!titulo) return { ok: false, erro: "Informe o nome do ciclo." };
      const inicio = dataOk(dados.inicio), fim = dataOk(dados.fim);
      if (!inicio || !fim || fim < inicio) return { ok: false, erro: "Confira as datas de início e fim." };
      const { unidades } = await basicos();
      const pedidas = Array.isArray(dados.unidadeIds) ? dados.unidadeIds : [];
      const unidadeIds = unidades.map((u) => u.id).filter((id) => pedidas.includes(id));
      if (!unidadeIds.length) return { ok: false, erro: "Escolha ao menos uma unidade." };
      const r = ok(await db().from("ciclos").insert({ titulo, inicio, fim, unidade_ids: unidadeIds, status: "rascunho", questionario_versao: (await questionarioAtual()).versao }).select(CICLO_COLS).single()) as CicloRow;
      return { ok: true, valor: paraCiclo(r) };
    },

    async abrirCiclo(id) {
      return mudarCiclo(id, async (c) => {
        if (c.status !== "rascunho") return "Só um ciclo em rascunho pode ser aberto.";
        if ((await ciclos()).some((x) => x.status === "aberto")) return "Já existe um ciclo aberto. Encerre-o antes de abrir outro.";
        // Fixa a versão do questionário em uso (não pode ser editado enquanto o ciclo estiver aberto)
        return { status: "aberto", questionario_versao: (await questionarioAtual()).versao };
      });
    },

    async encerrarCiclo(id) {
      return mudarCiclo(id, async (c) => (c.status !== "aberto" ? "Só um ciclo aberto pode ser encerrado." : { status: "encerrado" }));
    },

    async participacao(cicloId) {
      const vazio = { unidade: "Total", respondentes: 0, elegiveis: 0, percentual: 0 };
      if (!(await interno())) return { total: vazio, porUnidade: [] };
      const c = await cicloPorId(cicloId);
      if (!c) return { total: vazio, porUnidade: [] };
      const [parts, colabs] = await Promise.all([
        db().from("participacoes").select("colaborador_id").eq("ciclo_id", c.id),
        db().from("colaboradores").select("id, unidade_id").eq("ativo", true).in("unidade_id", c.unidadeIds),
      ]);
      const quem = new Set((ok(parts) as { colaborador_id: ID }[]).map((p) => p.colaborador_id));
      const todos = ok(colabs) as { id: ID; unidade_id: ID }[];
      const linha = (unidade: string, l: typeof todos): ParticipacaoUnidade => {
        const respondentes = l.filter((x) => quem.has(x.id)).length;
        return { unidade, respondentes, elegiveis: l.length, percentual: l.length ? Math.round((respondentes / l.length) * 100) : 0 };
      };
      const { unidades } = await basicos();
      // Só por unidade: por setor ou líder daria para deduzir quem faltou
      return { total: linha("Total", todos), porUnidade: unidades.filter((u) => c.unidadeIds.includes(u.id)).map((u) => linha(u.nome, todos.filter((x) => x.unidade_id === u.id))) };
    },

    async resultados(filtroArg) {
      if (!(await interno())) return { oculto: true };
      const filtro = obj(filtroArg);
      const c = await cicloPorId(filtro.cicloId);
      if (!c) return { oculto: true };
      const recorte = { unidadeId: uid(filtro.unidadeId), setorId: uid(filtro.setorId), liderId: uid(filtro.liderId) };
      const atual = await agregado(c.id, recorte);
      // Anonimato: abaixo de 5 respondentes o banco não devolve nada (nem comentário)
      if (!atual) return { oculto: true };
      const ant = (await ciclos()).filter((x) => x.status === "encerrado" && x.id !== c.id && x.fim < c.inicio).sort((a, b) => b.fim.localeCompare(a.fim))[0] ?? null;
      const anterior = ant ? await agregado(ant.id, recorte) : null;
      // Cada ciclo com a versão DELE do questionário (pergunta que mudou de sentido continua calculada certo)
      const notasAnt = anterior && ant ? notasDeMedias(anterior.perguntas, await dimsDaVersao(ant.questionarioVersao)) : [];
      const comentarios = ok(await db().rpc("avaliacao_comentarios", { p_ciclo: c.id, p_unidade: recorte.unidadeId, p_setor: recorte.setorId, p_lider: recorte.liderId })) as string[];
      return {
        oculto: false,
        respondentes: atual.respondentes,
        dimensoes: notasDeMedias(atual.perguntas, await dimsDaVersao(c.questionarioVersao)).map((d) => ({ ...d, anterior: notasAnt.find((x) => x.id === d.id)?.nota ?? null })),
        cicloAnterior: anterior && ant ? ant.titulo : null,
        comentarios,
      };
    },

    async resultadosLideranca(cicloIdArg, unidadeIdArg) {
      if (!(await interno())) return { linhas: [], haOcultos: false };
      const ciclo = await cicloPorId(cicloIdArg);
      if (!ciclo) return { linhas: [], haOcultos: false };
      const cicloId = ciclo.id;
      const dimsLider = (await dimsDaVersao(ciclo.questionarioVersao)).filter((d) => d.sobreLider);
      const r = ok(await db().rpc("avaliacao_lideranca", { p_ciclo: cicloId, p_unidade: uid(unidadeIdArg) })) as { linhas: { lider_id: ID; perguntas: Record<string, number> }[]; ha_ocultos: boolean };
      const nomes = new Map((ok(await db().from("lideres").select("id, nome")) as { id: ID; nome: string }[]).map((l) => [l.id, l.nome]));
      const linhas = [];
      for (const l of r.linhas) {
        const lid = notasDeMedias(l.perguntas, dimsLider)[0];
        if (lid) linhas.push({ lider: nomes.get(l.lider_id) ?? "", nota: lid.nota, risco: lid.risco });
      }
      return { linhas: linhas.sort((a, b) => a.nota - b.nota), haOcultos: r.ha_ocultos };
    },

    async relatorioPorUnidade(cicloIdArg) {
      if (!(await interno())) return [];
      const ciclo = await cicloPorId(cicloIdArg);
      if (!ciclo) return [];
      const cicloId = ciclo.id;
      const dims = await dimsDaVersao(ciclo.questionarioVersao);
      const recortes = [{ id: null as ID | null, nome: "Todas as unidades" }, ...(await basicos()).unidades.map((u) => ({ id: u.id as ID | null, nome: u.nome }))];
      return Promise.all(recortes.map(async ({ id, nome }) => {
        const a = await agregado(cicloId, { unidadeId: id });
        return a ? { unidade: nome, oculto: false, dimensoes: notasDeMedias(a.perguntas, dims).map(({ nome: n, nota, risco }) => ({ nome: n, nota, risco })) } : { unidade: nome, oculto: true, dimensoes: [] };
      }));
    },

    /* ===== Configurações ===== */

    async configuracoesPublicas() {
      return config();
    },

    async configuracoes() {
      if (!(await interno())) return null;
      const [cfg, questionario, todos, hist] = await Promise.all([
        config(), questionarioAtual(), ciclos(),
        db().from("configuracoes_historico").select("id, em, usuario_nome, secao, mudancas").order("em", { ascending: false }).limit(200),
      ]);
      const historico = (ok(hist) as { id: ID; em: string; usuario_nome: string; secao: SecaoConfig; mudancas: Mudanca[] }[])
        .map((h): RegistroConfig => ({ id: h.id, em: h.em, usuarioNome: h.usuario_nome, secao: h.secao, mudancas: h.mudancas }));
      return { config: cfg, questionario, cicloAberto: todos.find((c) => c.status === "aberto")?.titulo ?? null, cargos: await cargosConfig(), historico };
    },

    async salvarCargos(dadosArg) {
      const u = await interno();
      if (u?.papel !== "rh") return SO_RH_CONFIG;
      const { setores } = await basicos();
      const v = validarCargos(dadosArg, setores);
      if (!v.ok) return v;
      const mudancas = mudancasCargos(await cargosConfig(), v.valor, setores);
      if (!mudancas.length) return { ok: false, erro: "Nenhuma alteração para salvar." };
      ok(await db().rpc("configuracoes_salvar", {
        p_usuario: u.id, p_secao: "cargos", p_mudancas: mudancas,
        p_valores: { cargos_setores: v.valor.regras.map((r) => ({ termo: r.termo, setor_id: r.setorId })), setor_padrao_id: v.valor.setorPadraoId },
      }));
      return { ok: true, valor: await cargosConfig() };
    },

    async salvarPrivacidade(dadosArg) {
      const u = await interno();
      if (u?.papel !== "rh") return SO_RH_CONFIG;
      const v = validarPrivacidade(dadosArg);
      if (!v.ok) return v;
      const mudancas = mudancasPrivacidade(await config(), v.valor);
      if (!mudancas.length) return { ok: false, erro: "Nenhuma alteração para salvar." };
      // O banco sobe a versão do Aviso de Privacidade e grava o histórico na mesma transação
      const r = ok(await db().rpc("configuracoes_salvar", {
        p_usuario: u.id, p_secao: "privacidade", p_mudancas: mudancas,
        p_valores: { encarregado_nome: v.valor.encarregadoNome, encarregado_email: v.valor.encarregadoEmail, guarda_cadastro_anos: v.valor.guardaCadastroAnos, guarda_avaliacoes_anos: v.valor.guardaAvaliacoesAnos },
      })) as ConfigRow;
      configCache = paraConfig(r);
      return { ok: true, valor: configCache };
    },

    async salvarPrazosCanal(dadosArg) {
      const u = await interno();
      if (u?.papel !== "rh") return SO_RH_CONFIG;
      const v = validarCanal(dadosArg);
      if (!v.ok) return v;
      const mudancas = mudancasCanal(await config(), v.valor);
      if (!mudancas.length) return { ok: false, erro: "Nenhuma alteração para salvar." };
      const r = ok(await db().rpc("configuracoes_salvar", {
        p_usuario: u.id, p_secao: "canal", p_mudancas: mudancas,
        p_valores: { prazo_retorno_dias: v.valor.prazoRetornoDias, prazo_conclusao_dias: v.valor.prazoConclusaoDias },
      })) as ConfigRow;
      configCache = paraConfig(r);
      return { ok: true, valor: configCache };
    },

    async salvarQuestionario(dimensoesArg) {
      const u = await interno();
      if (u?.papel !== "rh") return SO_RH_CONFIG;
      if ((await ciclos()).some((c) => c.status === "aberto")) return { ok: false, erro: ERRO_CICLO_ABERTO };
      const atual = await questionarioAtual();
      const v = validarQuestionario(dimensoesArg, atual.dimensoes);
      if (!v.ok) return v;
      // O banco confere de novo que não há ciclo aberto, cria a versão e grava o histórico na mesma transação
      const res = await db().rpc("questionario_salvar", { p_usuario: u.id, p_dimensoes: v.valor.dimensoes, p_mudancas: v.valor.mudancas, p_versao_atual: atual.versao });
      if (res.error?.message === "ciclo_aberto") return { ok: false, erro: ERRO_CICLO_ABERTO };
      if (res.error?.message === "versao_mudou") return { ok: false, erro: "O questionário foi alterado por outra pessoa. Atualize a página." };
      const r = ok(res) as { versao: number; criada_em: string };
      return { ok: true, valor: { versao: r.versao, dimensoes: v.valor.dimensoes, criadaEm: r.criada_em } };
    },

    /* ===== Ações de melhoria ===== */

    async listarAcoes() {
      if (!(await interno())) return [];
      return (ok(await db().from("acoes").select("*")) as AcaoRow[]).map(paraAcao);
    },

    async salvarAcao(dadosArg) {
      if (!(await rh())) return SO_RH;
      const d = obj(dadosArg) as Partial<Record<keyof AcaoInput | "id", unknown>>;
      const titulo = txt(d.titulo, 300).trim();
      if (!titulo) return { ok: false, erro: "Informe o título da ação." };
      const status = txt(d.status, 30) as StatusAcao;
      if (!(status in STATUS_ACAO)) return { ok: false, erro: "Status inválido." };
      const dimensao = txt(d.dimensaoId, 50);
      const unidadeId = uid(d.unidadeId);
      const linha = {
        titulo, status, responsavel: txt(d.responsavel, 200).trim(), dimensao_id: dimensao && NOME_DIMENSAO[dimensao] ? dimensao : null,
        unidade_id: unidadeId && (await nomeUnidade(unidadeId)) ? unidadeId : null, prazo: dataOk(d.prazo), publicada: d.publicada === true,
      };
      const id = d.id === undefined || d.id === null || d.id === "" ? null : uid(d.id);
      if (d.id && !id) return { ok: false, erro: "Ação não encontrada." };
      const q = id ? db().from("acoes").update(linha).eq("id", id) : db().from("acoes").insert(linha);
      const r = ok(await q.select("*").maybeSingle()) as AcaoRow | null;
      return r ? { ok: true, valor: paraAcao(r) } : { ok: false, erro: "Ação não encontrada." };
    },

    async acoesPublicadas() {
      const r = ok(await db().from("acoes").select("id, titulo, dimensao_id, status").eq("publicada", true)) as Pick<AcaoRow, "id" | "titulo" | "dimensao_id" | "status">[];
      return r.map((a) => ({ id: a.id, titulo: a.titulo, dimensao: a.dimensao_id ? NOME_DIMENSAO[a.dimensao_id] ?? null : null, status: a.status }));
    },

    /* ===== Vagas ===== */

    async listarVagas() {
      if (!(await interno())) return [];
      return (ok(await db().from("vagas").select(VAGA_COLS).order("criada_em", { ascending: false })) as VagaRow[]).map(paraVaga);
    },

    async salvarVaga(dadosArg) {
      if (!(await rh())) return { ok: false, erro: "Só o RH pode alterar vagas." };
      const dados = obj(dadosArg);
      const d = {
        titulo: txt(dados.titulo, 200).trim(), jornada: txt(dados.jornada, 300).trim(), descricao: txt(dados.descricao, DESCRICAO_MAX).trim(),
        email: txt(dados.email, 200).trim().toLowerCase(), requisitos: lista(dados.requisitos), beneficios: lista(dados.beneficios),
        unidade_id: uid(dados.unidadeId), setor_id: uid(dados.setorId), contrato: txt(dados.contrato, 50) as Vaga["contrato"],
      };
      if (!d.titulo) return { ok: false, erro: "Informe o título da vaga." };
      const unidade = await nomeUnidade(d.unidade_id);
      if (!unidade) return { ok: false, erro: "Escolha a unidade." };
      if (!(await nomeSetor(d.setor_id))) return { ok: false, erro: "Escolha o setor." };
      if (!CONTRATOS.includes(d.contrato)) return { ok: false, erro: "Escolha o tipo de contrato." };
      if (!d.descricao) return { ok: false, erro: "Escreva a descrição da vaga." };
      if (!EMAIL_VALIDO.test(d.email)) return { ok: false, erro: "Informe um endereço válido para as candidaturas." };
      if (dados.id !== undefined && dados.id !== null && dados.id !== "") {
        return mudarVaga(dados.id, (v) => (v.status === "encerrada" ? "Vaga encerrada não pode ser editada." : d));
      }
      for (let tentativa = 0; tentativa < 5; tentativa++) {
        const slug = await slugLivre(d.titulo, unidade);
        const r = await db().from("vagas").insert({ ...d, slug, status: "rascunho", criada_em: hojeBrasil() }).select(VAGA_COLS).single();
        if (!r.error) return { ok: true, valor: paraVaga(r.data as VagaRow) };
        if (r.error.code !== "23505") throw new ErroBanco(r.error.code ?? "", r.error.message);
      }
      return { ok: false, erro: "Não foi possível salvar agora. Tente de novo." };
    },

    async publicarVaga(id) {
      return mudarVaga(id, (v) => (v.status !== "rascunho" ? "Só uma vaga em rascunho pode ser publicada." : { status: "publicada", publicada_em: hojeBrasil() }));
    },

    async despublicarVaga(id) {
      return mudarVaga(id, (v) => (v.status !== "publicada" ? "Só uma vaga publicada pode voltar para rascunho." : { status: "rascunho" }));
    },

    async encerrarVaga(id) {
      return mudarVaga(id, (v) => (v.status === "encerrada" ? "A vaga já está encerrada." : { status: "encerrada", encerrada_em: hojeBrasil() }));
    },

    async vagasPublicadas() {
      const r = (ok(await db().from("vagas").select(VAGA_COLS).eq("status", "publicada").order("publicada_em", { ascending: false })) as VagaRow[]).map(paraVaga);
      return Promise.all(r.map(paraVagaPublica));
    },

    async vagaPorSlug(slugArg) {
      const slug = txt(slugArg, 120);
      if (!/^[a-z0-9-]+$/.test(slug)) return null;
      const r = ok(await db().from("vagas").select(VAGA_COLS).eq("slug", slug).neq("status", "rascunho").maybeSingle()) as VagaRow | null;
      return r ? paraVagaPublica(paraVaga(r)) : null;
    },
  };
  return repo;
}

/** Métodos que o navegador pode chamar (a mesma lista do http-repo; restaurarDemo nunca existe aqui) */
export const METODOS_PERMITIDOS = new Set<string>(METODOS);
