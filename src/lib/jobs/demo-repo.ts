/**
 * Implementação do JobsRepo para o MODO DEMO: tudo fica no navegador (localStorage, prefixo "mn_jobs_demo_";
 * sessões no sessionStorage). Só para apresentação: não há segurança real aqui (no Supabase, senhas ficam no
 * Supabase Auth e as permissões nas políticas RLS). As regras de anonimato e de permissão, porém, são as
 * mesmas que a implementação definitiva precisa seguir.
 */
import { cpfValido, soDigitos } from "./cpf";
import { COLABORADORES, DEMO_SENHA, INTERNOS, LIDERES, SETORES, UNIDADES } from "./demo-seed";
import type { JobsRepo, LoginColaboradorResultado, Salvar } from "./repo";
import type {
  Colaborador, ColaboradorInput, Data, Denuncia, FiltroColaboradores, ID, Lider,
  SessaoColaborador, SessaoInterna, Setor, Unidade, UsuarioInterno,
} from "./types";

const P = "mn_jobs_demo_";
/** Muda quando o formato dos dados fictícios mudar: força recarregar o seed */
const VERSAO = "1";

const K = {
  versao: P + "versao",
  unidades: P + "unidades",
  setores: P + "setores",
  lideres: P + "lideres",
  colaboradores: P + "colaboradores",
  /** colaboradorId -> hash da senha */
  senhas: P + "senhas",
  internos: P + "internos",
  senhasInternas: P + "senhas_internas",
  denuncias: P + "denuncias",
  mensagens: P + "mensagens",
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

const hoje = (): Data => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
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
  gravar(K.denuncias, []);
  gravar(K.mensagens, []);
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

function gerarProtocolo(): string {
  const letras = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 8; i++) s += letras[Math.floor(Math.random() * letras.length)];
  return `MN-${s.slice(0, 4)}-${s.slice(4)}`;
}

/* ---------- Repositório ---------- */

export const demoRepo: JobsRepo = {
  async loginColaborador(cpf, senha): Promise<LoginColaboradorResultado> {
    garantirSeed();
    const c = colaboradores().find((x) => x.cpf === soDigitos(cpf));
    if (!c || !c.ativo) return { ok: false, motivo: "invalido" };
    if (!c.senhaDefinida) return { ok: false, motivo: "primeiro_acesso" };
    if (ler<Record<ID, string>>(K.senhas, {})[c.id] !== hashSenha(c.id, senha)) return { ok: false, motivo: "invalido" };
    const sessao = { colaboradorId: c.id, nome: c.nome };
    gravar(K.sessaoColab, sessao, "session");
    return { ok: true, sessao };
  },

  async definirSenha(cpf, dataAdmissao, senha) {
    garantirSeed();
    const lista = colaboradores();
    const c = lista.find((x) => x.cpf === soDigitos(cpf));
    if (!c || !c.ativo || c.senhaDefinida || !c.dataAdmissao || c.dataAdmissao !== dataAdmissao || senha.length < 8) return { ok: false };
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
    return {
      colaboradoresAtivos: ativos.length,
      colaboradoresInativos: lista.length - ativos.length,
      primeirosAcessosPendentes: ativos.filter((c) => !c.senhaDefinida).length,
      lideres: podeLer() ? ler<Lider[]>(K.lideres, []).length : 0,
      porUnidade: ler<Unidade[]>(K.unidades, []).map((u) => ({ unidade: u.nome, ativos: ativos.filter((c) => c.unidadeId === u.id).length })),
    };
  },

  async criarDenuncia(dados) {
    garantirSeed();
    const base = { id: novoId("dn"), protocolo: gerarProtocolo(), tema: dados.tema.trim(), relato: dados.relato.trim(), unidadeId: dados.unidadeId, status: "recebida" as const, criadaEm: hoje() };
    let denuncia: Denuncia;
    if (dados.tipo === "identificada") {
      // Identificada: o colaboradorId vem da sessão, nunca de um campo do formulário
      const s = sessaoColab();
      if (!s) throw new Error("Para se identificar, entre com seu CPF e senha.");
      denuncia = { ...base, tipo: "identificada", colaboradorId: s.colaboradorId };
    } else {
      // Anônima: nada de quem enviou (nem sessão, nem hora)
      denuncia = { ...base, tipo: "anonima", colaboradorId: null };
    }
    gravar(K.denuncias, [...ler<Denuncia[]>(K.denuncias, []), denuncia]);
    return { protocolo: denuncia.protocolo };
  },

  async buscarDenunciaPorProtocolo(protocolo) {
    garantirSeed();
    const p = protocolo.trim().toUpperCase();
    return ler<Denuncia[]>(K.denuncias, []).find((d) => d.protocolo === p) ?? null;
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
