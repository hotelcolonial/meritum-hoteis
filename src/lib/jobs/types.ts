/**
 * Modelo de dados do sistema de Carreiras (Canal de Ética, avaliações e painel interno).
 * Vale para qualquer backend (demo no navegador agora, Supabase depois).
 *
 * ANONIMATO (regra do modelo, não da tela):
 * - Participacao só registra QUE a pessoa respondeu um ciclo; Resposta não tem colaboradorId e guarda só a data.
 * - Denuncia anônima não guarda nenhum dado de quem enviou; a identificada guarda colaboradorId só por escolha da pessoa.
 */

export type ID = string;
/** Data sem hora, no formato AAAA-MM-DD */
export type Data = string;

export type Unidade = { id: ID; nome: string };
export type Setor = { id: ID; nome: string };

export type Lider = { id: ID; nome: string; unidadeId: ID; setorId: ID; cargo: string };

export type Colaborador = {
  id: ID;
  nome: string;
  /** Só dígitos (11) */
  cpf: string;
  unidadeId: ID;
  setorId: ID;
  cargo: string;
  liderId: ID | null;
  ativo: boolean;
  /** false até o primeiro acesso (a pessoa cria a própria senha) */
  senhaDefinida: boolean;
  /** Conferida no primeiro acesso */
  dataAdmissao: Data | null;
};

/** O que o RH preenche ao cadastrar ou importar (senha nunca passa por aqui) */
export type ColaboradorInput = Omit<Colaborador, "id" | "senhaDefinida">;

export type PapelInterno = "rh" | "diretoria";
export type UsuarioInterno = { id: ID; nome: string; email: string; papel: PapelInterno };

export type Vaga = {
  id: ID;
  titulo: string;
  unidadeId: ID;
  contrato: string;
  descricao: string;
  link: string;
  publicada: boolean;
  criadaEm: Data;
};

export type TipoDenuncia = "anonima" | "identificada";
export type StatusDenuncia = "recebida" | "em_analise" | "concluida";

type DenunciaBase = {
  id: ID;
  /** Código que a pessoa usa para acompanhar */
  protocolo: string;
  tema: string;
  relato: string;
  unidadeId: ID | null;
  status: StatusDenuncia;
  criadaEm: Data;
};
/** Anônima: o tipo impede guardar quem enviou */
export type DenunciaAnonima = DenunciaBase & { tipo: "anonima"; colaboradorId: null };
/** Identificada: só quando a pessoa escolhe se identificar */
export type DenunciaIdentificada = DenunciaBase & { tipo: "identificada"; colaboradorId: ID };
export type Denuncia = DenunciaAnonima | DenunciaIdentificada;

export type MensagemDenuncia = {
  id: ID;
  denunciaId: ID;
  autor: "denunciante" | "rh";
  texto: string;
  criadaEm: Data;
};

export type Ciclo = { id: ID; titulo: string; inicio: Data; fim: Data; status: "rascunho" | "aberto" | "encerrado" };

export type Pergunta = {
  id: ID;
  cicloId: ID;
  texto: string;
  tipo: "escala" | "texto";
  /** Sobre o trabalho em geral ou sobre a liderança direta */
  alvo: "trabalho" | "lideranca";
  ordem: number;
};

/** Só registra que a pessoa respondeu o ciclo (para não responder duas vezes). Nunca ligada às respostas. */
export type Participacao = { cicloId: ID; colaboradorId: ID; data: Data };

/** Resposta anônima: sem colaboradorId e sem hora */
export type Resposta = {
  id: ID;
  cicloId: ID;
  liderId: ID | null;
  unidadeId: ID;
  setorId: ID;
  perguntaId: ID;
  valor: number | string;
  data: Data;
};

export type Acao = {
  id: ID;
  titulo: string;
  descricao: string;
  responsavel: string;
  unidadeId: ID | null;
  setorId: ID | null;
  prazo: Data | null;
  status: "planejada" | "em_andamento" | "concluida";
  origem: "avaliacao" | "denuncia" | "outro";
};

/* ---------- Sessões e consultas ---------- */

export type SessaoColaborador = { colaboradorId: ID; nome: string };
export type SessaoInterna = { usuarioId: ID; nome: string; email: string; papel: PapelInterno };

export type PerfilColaborador = { id: ID; nome: string; unidade: string; setor: string; cargo: string };

export type FiltroColaboradores = { busca?: string; unidadeId?: ID; setorId?: ID };

export type Resumo = {
  colaboradoresAtivos: number;
  colaboradoresInativos: number;
  primeirosAcessosPendentes: number;
  lideres: number;
  porUnidade: { unidade: string; ativos: number }[];
};

export type NovaDenuncia =
  | { tipo: "anonima"; tema: string; relato: string; unidadeId: ID | null }
  | { tipo: "identificada"; tema: string; relato: string; unidadeId: ID | null };
