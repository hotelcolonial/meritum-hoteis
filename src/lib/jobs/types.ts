/**
 * Modelo de dados do sistema de Carreiras (Canal de Ética, avaliações e painel interno).
 * Vale para qualquer backend (demo no navegador agora, Supabase depois).
 *
 * ANONIMATO (regra do modelo, não da tela):
 * - Participacao só registra QUE a pessoa respondeu um ciclo (com a data); Resposta e comentário não têm colaboradorId
 *   nem data, só o ciclo: assim não dá para cruzar a data da participação com a data da resposta.
 * - Denuncia anônima não guarda nenhum dado de quem enviou; a identificada guarda colaboradorId só por escolha da pessoa.
 */

import type { Dimensao } from "./questionario";

export type ID = string;
/** Data sem hora, no formato AAAA-MM-DD */
export type Data = string;

export type Unidade = { id: ID; nome: string };
export type Setor = { id: ID; nome: string };

export type Lider = { id: ID; nome: string; unidadeId: ID; setorId: ID; cargo: string };
export type LiderInput = Omit<Lider, "id">;

export type Colaborador = {
  id: ID;
  nome: string;
  /** Só dígitos (11). null até o primeiro acesso de quem foi importado sem CPF (a pessoa informa ao ativar). */
  cpf: string | null;
  unidadeId: ID;
  setorId: ID;
  cargo: string;
  liderId: ID | null;
  ativo: boolean;
  /** false até o primeiro acesso (a pessoa cria a própria senha com o código de ativação) */
  senhaDefinida: boolean;
  dataAdmissao: Data | null;
  /** Sem senha ainda: último dia de validade do código de ativação (null = sem código). O código em si, nunca. */
  codigoExpiraEm: Data | null;
};

/** O que o RH preenche ao cadastrar ou importar (senha e código nunca passam por aqui) */
export type ColaboradorInput = Omit<Colaborador, "id" | "senhaDefinida" | "codigoExpiraEm">;

export type PapelInterno = "rh" | "diretoria";
export type UsuarioInterno = { id: ID; nome: string; email: string; papel: PapelInterno };

export const CONTRATOS = ["CLT", "Temporário", "Estágio", "Jovem Aprendiz"] as const;
export type Contrato = (typeof CONTRATOS)[number];
export const STATUS_VAGA = { rascunho: "Rascunho", publicada: "Publicada", encerrada: "Encerrada" } as const;
export type StatusVaga = keyof typeof STATUS_VAGA;
export const EMAIL_CANDIDATURA = "rh@meritumhoteis.com.br";

export type Vaga = {
  id: ID;
  /** Endereço da página da vaga (/jobs/vagas/[slug]); fixo depois de criado */
  slug: string;
  titulo: string;
  unidadeId: ID;
  setorId: ID;
  contrato: Contrato;
  /** Jornada ou escala (texto livre) */
  jornada: string;
  descricao: string;
  requisitos: string[];
  beneficios: string[];
  /** Para onde vão as candidaturas */
  email: string;
  status: StatusVaga;
  criadaEm: Data;
  publicadaEm: Data | null;
  encerradaEm: Data | null;
};
export type VagaInput = Pick<Vaga, "titulo" | "unidadeId" | "setorId" | "contrato" | "jornada" | "descricao" | "requisitos" | "beneficios" | "email">;
/** O que as páginas públicas mostram (publicadas e encerradas; rascunho nunca) */
export type VagaPublica = Omit<Vaga, "id" | "unidadeId" | "setorId" | "criadaEm" | "status"> & { unidade: string; setor: string; status: "publicada" | "encerrada" };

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
  /** Primeira ação da comissão (mudança de status ou mensagem): prazo do primeiro retorno (Configurações) */
  primeiroRetornoEm: Data | null;
  /** Concluída ou arquivada: prazo de conclusão (Configurações) */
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

/* ---------- Avaliações (NR-1) ---------- */

/** Ciclo de avaliação: rascunho (criado), aberto (recebendo respostas) e encerrado */
export type Ciclo = {
  id: ID; titulo: string; inicio: Data; fim: Data; unidadeIds: ID[]; status: "rascunho" | "aberto" | "encerrado";
  /** Versão do questionário usada (fixada ao abrir o ciclo): os resultados do ciclo são calculados com ela */
  questionarioVersao: number;
};

/** Só registra QUE a pessoa respondeu o ciclo (para não responder duas vezes). Nunca ligada às respostas. */
export type Participacao = { cicloId: ID; colaboradorId: ID; data: Data };

/** Resposta anônima (uma por pergunta): sem colaboradorId e sem data, só o ciclo. Pergunta: id em questionario.ts */
export type Resposta = {
  id: ID;
  cicloId: ID;
  liderId: ID | null;
  unidadeId: ID;
  setorId: ID;
  perguntaId: string;
  /** 1 a 5 */
  valor: number;
};

/** Comentário livre: separado das respostas, sem colaboradorId e sem data, só o ciclo */
export type ComentarioAvaliacao = { id: ID; cicloId: ID; liderId: ID | null; unidadeId: ID; setorId: ID; texto: string };

export const STATUS_ACAO = { planejada: "Planejada", em_andamento: "Em andamento", concluida: "Concluída" } as const;
export type StatusAcao = keyof typeof STATUS_ACAO;

/** Ação de melhoria (plano de ação do PGR). "publicada" aparece no quadro da landing /jobs. */
export type Acao = {
  id: ID;
  titulo: string;
  /** id da dimensão do questionário (ou null) */
  dimensaoId: string | null;
  unidadeId: ID | null;
  responsavel: string;
  prazo: Data | null;
  status: StatusAcao;
  publicada: boolean;
};
export type AcaoInput = Omit<Acao, "id">;
/** O que a landing pública mostra: só título, dimensão e status */
export type AcaoPublica = { id: ID; titulo: string; dimensao: string | null; status: StatusAcao };

/* ---------- Sessões e consultas ---------- */

export type SessaoColaborador = { colaboradorId: ID; nome: string };
export type SessaoInterna = { usuarioId: ID; nome: string; email: string; papel: PapelInterno };

export type PerfilColaborador = { id: ID; nome: string; unidade: string; setor: string; cargo: string };

/** liderId: "sem" = só quem está sem líder (o RH completa depois da importação) */
export type FiltroColaboradores = { busca?: string; unidadeId?: ID; setorId?: ID; liderId?: ID | "sem" };

export type Resumo = {
  colaboradoresAtivos: number;
  colaboradoresInativos: number;
  primeirosAcessosPendentes: number;
  lideres: number;
  porUnidade: { unidade: string; ativos: number; pendentes: number }[];
  /** Só as denúncias que o papel pode ver */
  denunciasPorStatus: Record<StatusDenuncia, number>;
  denunciasAtrasadas: number;
  /** Ciclo aberto: participação geral (nunca por setor) */
  avaliacaoAberta: { titulo: string; percentual: number } | null;
  vagasPublicadas: number;
  /** Último ciclo encerrado: dimensões em risco Alto (no geral da empresa) */
  ultimoEncerrado: { titulo: string; dimensoesAlto: string[] } | null;
};

/** Avaliação do colaborador logado no ciclo aberto */
export type MinhaAvaliacao = {
  ciclo: { id: ID; titulo: string; fim: Data };
  respondidaEm: Data | null;
  /** Questionário do ciclo, só com as perguntas ativas */
  dimensoes: Dimensao[];
};

/** Participação por unidade (nunca por setor ou líder, para não expor quem faltou) */
export type ParticipacaoUnidade = { unidade: string; respondentes: number; elegiveis: number; percentual: number };

export type FiltroResultados = { cicloId: ID; unidadeId?: ID; setorId?: ID; liderId?: ID };

/** Resultado agregado de um recorte. Oculto (menos de 5 respondentes): nenhum número. */
export type ResultadoAvaliacao =
  | { oculto: true }
  | {
      oculto: false;
      respondentes: number;
      dimensoes: { id: string; nome: string; nota: number; risco: "baixo" | "moderado" | "alto"; anterior: number | null }[];
      /** Ciclo usado na comparação */
      cicloAnterior: string | null;
      /** Em ordem aleatória e sem data */
      comentarios: string[];
    };

export type LiderancaLinha = { lider: string; nota: number; risco: "baixo" | "moderado" | "alto" };

/** Relatório por unidade (exportação para o PGR) */
export type RelatorioUnidade = { unidade: string; oculto: boolean; dimensoes: { nome: string; nota: number; risco: "baixo" | "moderado" | "alto" }[] };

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

/** Prazos do primeiro retorno e da conclusão (dias definidos em Configurações; iniciais: 7 e 30) */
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
