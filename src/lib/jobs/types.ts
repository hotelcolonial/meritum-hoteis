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

/* ---------- Canal de Ética (denúncias) ---------- */

export const CATEGORIAS = {
  assedio_moral: "Assédio moral",
  assedio_sexual: "Assédio sexual",
  discriminacao: "Discriminação",
  seguranca_saude: "Segurança e saúde",
  riscos_psicossociais: "Riscos psicossociais (estresse, sobrecarga, jornada)",
  condutas_inadequadas: "Condutas inadequadas (fraude, desvio, abuso)",
  outro: "Outro",
} as const;
export type Categoria = keyof typeof CATEGORIAS;

/** Quem recebe: "Somente" quando a situação envolve alguém do RH ou da Diretoria */
export const DESTINOS = { rh_diretoria: "RH e Diretoria", diretoria: "Somente Diretoria", rh: "Somente RH" } as const;
export type Destino = keyof typeof DESTINOS;

export const STATUS = { recebida: "Recebida", em_analise: "Em análise", em_apuracao: "Em apuração", concluida: "Concluída", arquivada: "Arquivada" } as const;
export type StatusDenuncia = keyof typeof STATUS;

/** Quando aconteceu: data aproximada ou "acontece com frequência" */
export type Quando = { data: Data | null; frequente: boolean };

type DenunciaBase = {
  id: ID;
  /** MRT-AAAA-000000: o que a pessoa usa para acompanhar (nunca vai na URL) */
  protocolo: string;
  /** Hash da senha de acompanhamento (a senha em si só aparece uma vez, na confirmação) */
  senhaHash: string;
  categoria: Categoria;
  unidadeId: ID | null;
  setorId: ID | null;
  quando: Quando;
  descricao: string;
  envolvidos: string;
  testemunhas: string;
  destino: Destino;
  status: StatusDenuncia;
  /** Linha do tempo pública (só datas) */
  historico: { status: StatusDenuncia; data: Data }[];
  /** Só a data, sem hora */
  criadaEm: Data;
  /** Primeira ação da comissão (mudança de status ou mensagem): prazo de 7 dias */
  primeiroRetornoEm: Data | null;
  /** Concluída ou arquivada: prazo de 30 dias */
  encerradaEm: Data | null;
  /** Mostrada ao denunciante quando concluída */
  respostaFinal: string | null;
};
/** Anônima: o tipo impede guardar quem enviou */
export type DenunciaAnonima = DenunciaBase & { identificacao: "anonima"; colaboradorId: null };
/** Identificada: só quando a pessoa escolhe se identificar (e está logada) */
export type DenunciaIdentificada = DenunciaBase & { identificacao: "identificada"; colaboradorId: ID };
export type Denuncia = DenunciaAnonima | DenunciaIdentificada;

/** Mensagens trocadas entre o denunciante e a comissão (visíveis às duas partes). Só a data. */
export type MensagemDenuncia = {
  id: ID;
  denunciaId: ID;
  autor: "denunciante" | "comissao";
  texto: string;
  criadaEm: Data;
};

/** Notas internas da comissão: NUNCA aparecem para o denunciante */
export type NotaInterna = { id: ID; denunciaId: ID; autorNome: string; texto: string; em: string };

/** Auditoria: quem abriu, quem mudou status, mensagens e notas (data e hora; é a comissão, não o denunciante) */
export type EventoAuditoria = {
  id: ID;
  denunciaId: ID;
  usuarioNome: string;
  papel: PapelInterno;
  acao: "abriu" | "status" | "mensagem" | "nota";
  detalhe: string;
  em: string;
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
  porUnidade: { unidade: string; ativos: number; pendentes: number }[];
  /** Só as denúncias que o papel pode ver */
  denunciasPorStatus: Record<StatusDenuncia, number>;
  denunciasAtrasadas: number;
};

export type NovaDenuncia = {
  categoria: Categoria;
  unidadeId: ID | null;
  setorId: ID | null;
  quando: Quando;
  descricao: string;
  envolvidos: string;
  testemunhas: string;
  /** "identificada" só funciona com o colaborador logado (o id vem da sessão, nunca do formulário) */
  identificacao: "anonima" | "identificada";
  destino: Destino;
};

/** Prazos: primeiro retorno em até 7 dias e conclusão em até 30 dias */
export type Prazos = { retornoAte: Data; conclusaoAte: Data; atrasada: boolean; motivo: string | null };

/** O que o denunciante vê (sem notas internas, sem auditoria, sem destino interno de trabalho) */
export type DenunciaPublica = {
  id: ID;
  protocolo: string;
  categoria: Categoria;
  unidade: string | null;
  identificacao: "anonima" | "identificada";
  status: StatusDenuncia;
  historico: { status: StatusDenuncia; data: Data }[];
  criadaEm: Data;
  mensagens: { autor: "denunciante" | "comissao"; texto: string; criadaEm: Data }[];
  respostaFinal: string | null;
};

export type DenunciaResumo = {
  id: ID;
  protocolo: string;
  categoria: Categoria;
  unidade: string | null;
  setor: string | null;
  status: StatusDenuncia;
  destino: Destino;
  identificacao: "anonima" | "identificada";
  criadaEm: Data;
  primeiroRetornoEm: Data | null;
  prazos: Prazos;
};

export type DenunciaDetalhe = DenunciaResumo & {
  quando: Quando;
  descricao: string;
  envolvidos: string;
  testemunhas: string;
  historico: { status: StatusDenuncia; data: Data }[];
  respostaFinal: string | null;
  /** Só nas identificadas */
  colaborador: { nome: string; unidade: string; setor: string } | null;
  mensagens: MensagemDenuncia[];
  notas: NotaInterna[];
  auditoria: EventoAuditoria[];
};

export type FiltroDenuncias = { status?: StatusDenuncia; categoria?: Categoria; unidadeId?: ID; de?: Data; ate?: Data };
