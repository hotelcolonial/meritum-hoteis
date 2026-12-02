import type {
  Vaga, VagaInput, VagaPublica,
  Acao, AcaoInput, AcaoPublica, Ciclo, FiltroResultados, LiderancaLinha, MinhaAvaliacao, ParticipacaoUnidade,
  RelatorioUnidade, ResultadoAvaliacao,
  Colaborador, ColaboradorInput, Data, DenunciaDetalhe, DenunciaPublica, DenunciaResumo, FiltroColaboradores,
  FiltroDenuncias, ID, Lider, LiderInput, NovaDenuncia, PerfilColaborador, Resumo, SessaoColaborador, SessaoInterna, Setor,
  StatusDenuncia, Unidade,
} from "./types";
import type { ConfigCanal, ConfigPrivacidade, Configuracoes, DimensaoEditada, PainelConfiguracoes, QuestionarioVersao } from "./configuracoes";

export type LoginColaboradorResultado =
  | { ok: true; sessao: SessaoColaborador }
  /** Mesmo motivo para CPF inexistente, senha errada ou cadastro inativo: a tela mostra uma mensagem genérica */
  | { ok: false; motivo: "invalido" }
  /** CPF ativo que ainda não criou senha: a tela vai para "Primeiro acesso" */
  | { ok: false; motivo: "primeiro_acesso" }
  /**
   * Senha temporária (redefinida pelo RH): a tela pede a nova senha (trocarSenhaColaborador). avisoPendente: a
   * pessoa ainda não deu ciência da versão atual do Aviso de Privacidade (a troca também pede a ciência).
   */
  | { ok: false; motivo: "trocar_senha"; avisoPendente: boolean }
  /**
   * Senha certa, mas o Aviso de Privacidade mudou desde a última ciência: a tela mostra o resumo e a caixa de
   * ciência e chama loginColaborador de novo com avisoVersao. A sessão só é criada depois da ciência.
   */
  | { ok: false; motivo: "aviso_privacidade"; versao: string };

/** Login interno: null para e-mail ou senha errados; trocarSenha quando a senha é temporária (troca obrigatória) */
export type LoginInternoResultado = SessaoInterna | null | { trocarSenha: true };

export type Salvar<T> = { ok: true; valor: T } | { ok: false; erro: string };

/**
 * Contrato entre as telas de Carreiras e o backend. As telas só usam esta interface (nunca o
 * localStorage nem o cliente do Supabase direto). Trocar de backend = escrever outra implementação.
 *
 * Permissões ficam AQUI: no Supabase, o servidor confere a sessão em cada rota (src/app/api/jobs) e o banco só
 * aceita o service_role, com o anonimato garantido em funções SQL. Só o RH altera cadastros; a Diretoria só lê.
 */
export interface JobsRepo {
  /* Colaborador */
  /** avisoVersao: ciência da versão atual do Aviso de Privacidade (quando o login devolveu "aviso_privacidade") */
  loginColaborador(cpf: string, senha: string, avisoVersao?: string): Promise<LoginColaboradorResultado>;
  /**
   * Primeiro acesso: confere a data de admissão, registra a ciência do Aviso de Privacidade (avisoVersao precisa ser
   * a versão atual, Configuracoes.avisoVersao; grava a versão e a data no cadastro) e cria a senha. Já deixa a pessoa logada.
   */
  definirSenha(cpf: string, dataAdmissao: Data, senha: string, avisoVersao: string): Promise<{ ok: true; sessao: SessaoColaborador } | { ok: false }>;
  sessaoColaborador(): Promise<SessaoColaborador | null>;
  meuPerfil(): Promise<PerfilColaborador | null>;
  sairColaborador(): Promise<void>;
  /** Troca obrigatória da senha temporária (só no Supabase). Confere a senha atual e já deixa a pessoa logada. */
  trocarSenhaColaborador?(cpf: string, senhaAtual: string, novaSenha: string, avisoVersao?: string): Promise<{ ok: true; sessao: SessaoColaborador } | { ok: false }>;

  /* Usuários internos (RH e Diretoria) */
  loginInterno(email: string, senha: string): Promise<LoginInternoResultado>;
  /** Troca obrigatória da senha temporária (só no Supabase). Confere a senha atual e já deixa a pessoa logada. */
  trocarSenhaInterna?(email: string, senhaAtual: string, novaSenha: string): Promise<SessaoInterna | null>;
  sessaoInterna(): Promise<SessaoInterna | null>;
  sairInterno(): Promise<void>;

  /* Cadastros (leitura: RH e Diretoria; escrita: só RH) */
  listarUnidades(): Promise<Unidade[]>;
  listarSetores(): Promise<Setor[]>;
  listarLideres(): Promise<Lider[]>;
  /** Só RH. Sem id cria, com id edita. */
  salvarLider(dados: LiderInput & { id?: ID }): Promise<Salvar<Lider>>;
  listarColaboradores(filtro?: FiltroColaboradores): Promise<Colaborador[]>;
  /** Sem id cria, com id edita */
  salvarColaborador(dados: ColaboradorInput & { id?: ID }): Promise<Salvar<Colaborador>>;
  definirAtivo(id: ID, ativo: boolean): Promise<Salvar<Colaborador>>;
  /** Linhas já validadas na prévia; o repositório confere de novo (CPF válido e sem duplicidade) */
  importarColaboradores(linhas: ColaboradorInput[]): Promise<{ importados: number; erros: { linha: number; erro: string }[] }>;
  /** Só RH (só no Supabase): gera uma senha temporária (mostrada uma vez) e obriga a troca no próximo acesso */
  redefinirSenhaColaborador?(id: ID): Promise<Salvar<{ senhaTemporaria: string }>>;
  resumo(): Promise<Resumo>;

  /* Canal de Ética: denunciante (sem login, ou logado para as identificadas) */
  /** Devolve o protocolo e a senha de acompanhamento (a senha só existe aqui; depois, só o hash) */
  criarDenuncia(dados: NovaDenuncia): Promise<{ protocolo: string; senha: string; criadaEm: Data }>;
  /** Protocolo + senha. Mesmo resultado (null) para protocolo inexistente ou senha errada. */
  acompanharDenuncia(protocolo: string, senha: string): Promise<DenunciaPublica | null>;
  responderComoDenunciante(protocolo: string, senha: string, texto: string): Promise<boolean>;
  /** Só as identificadas do colaborador logado */
  minhasDenuncias(): Promise<DenunciaPublica[]>;
  responderMinhaDenuncia(id: ID, texto: string): Promise<boolean>;

  /* Canal de Ética: comissão. Cada papel só vê o que foi enviado para ele (RH: "RH e Diretoria" e "Somente RH";
     Diretoria: "RH e Diretoria" e "Somente Diretoria"). Não existe apagar: só arquivar, com justificativa. */
  listarDenuncias(filtro?: FiltroDenuncias): Promise<DenunciaResumo[]>;
  /** Registra "abriu" na auditoria */
  abrirDenuncia(id: ID): Promise<DenunciaDetalhe | null>;
  /** Justificativa obrigatória (fica na auditoria). Concluída exige a resposta final ao denunciante. */
  mudarStatus(id: ID, status: StatusDenuncia, justificativa: string, respostaFinal?: string): Promise<Salvar<DenunciaDetalhe>>;
  enviarMensagemComissao(id: ID, texto: string): Promise<Salvar<DenunciaDetalhe>>;
  adicionarNotaInterna(id: ID, texto: string): Promise<Salvar<DenunciaDetalhe>>;

  /* Avaliações (NR-1). ANONIMATO: as telas nunca recebem respostas individuais, só agregados; recorte com menos
     de 5 respondentes volta como { oculto: true }, sem número nenhum. Ciclos: só o RH cria, abre e encerra. */
  /** Colaborador logado: ciclo aberto da unidade dele e se já respondeu */
  minhaAvaliacao(): Promise<MinhaAvaliacao | null>;
  /** Grava a participação (quem respondeu) e, separadas e sem colaboradorId, as respostas e o comentário. Uma vez por ciclo. */
  responderAvaliacao(cicloId: ID, respostas: Record<string, number>, comentario: string): Promise<Salvar<{ data: Data }>>;
  listarCiclos(): Promise<Ciclo[]>;
  criarCiclo(dados: { titulo: string; inicio: Data; fim: Data; unidadeIds: ID[] }): Promise<Salvar<Ciclo>>;
  abrirCiclo(id: ID): Promise<Salvar<Ciclo>>;
  encerrarCiclo(id: ID): Promise<Salvar<Ciclo>>;
  participacao(cicloId: ID): Promise<{ total: ParticipacaoUnidade; porUnidade: ParticipacaoUnidade[] }>;
  resultados(filtro: FiltroResultados): Promise<ResultadoAvaliacao>;
  /** Só líderes com 5 ou mais respostas */
  resultadosLideranca(cicloId: ID, unidadeId?: ID): Promise<{ linhas: LiderancaLinha[]; haOcultos: boolean }>;
  relatorioPorUnidade(cicloId: ID): Promise<RelatorioUnidade[]>;

  /* Configurações (Painel interno > Configurações): só o RH altera; a Diretoria só vê. Toda alteração entra no
     histórico (quem, quando, o que mudou). Regras em configuracoes.ts. */
  /** Pública (sem login): encarregado, prazos e versão do Aviso de Privacidade */
  configuracoesPublicas(): Promise<Configuracoes>;
  /** RH e Diretoria: configurações, questionário atual, ciclo aberto e histórico; null sem sessão interna */
  configuracoes(): Promise<PainelConfiguracoes | null>;
  /** Só RH. Qualquer mudança sobe a versão do Aviso de Privacidade (nova ciência no próximo acesso) */
  salvarPrivacidade(dados: ConfigPrivacidade): Promise<Salvar<Configuracoes>>;
  /** Só RH. Prazos do primeiro retorno e da conclusão (indicador "Atrasada") */
  salvarPrazosCanal(dados: ConfigCanal): Promise<Salvar<Configuracoes>>;
  /** Só RH, sem ciclo aberto. Cria uma nova versão do questionário */
  salvarQuestionario(dimensoes: DimensaoEditada[]): Promise<Salvar<QuestionarioVersao>>;

  /* Ações de melhoria: o RH cadastra; a Diretoria vê. As publicadas aparecem na landing /jobs. */
  listarAcoes(): Promise<Acao[]>;
  salvarAcao(dados: AcaoInput & { id?: ID }): Promise<Salvar<Acao>>;
  /** Pública (sem login): só as publicadas, com o mínimo de dados */
  acoesPublicadas(): Promise<AcaoPublica[]>;

  /* Vagas: o RH cria, edita, publica, despublica e encerra (sem apagar); a Diretoria só vê.
     As páginas públicas (landing, /jobs/vagas e /jobs/vagas/[slug]) leem sem login. */
  listarVagas(): Promise<Vaga[]>;
  salvarVaga(dados: VagaInput & { id?: ID }): Promise<Salvar<Vaga>>;
  publicarVaga(id: ID): Promise<Salvar<Vaga>>;
  /** Volta para rascunho (sai das páginas públicas) */
  despublicarVaga(id: ID): Promise<Salvar<Vaga>>;
  encerrarVaga(id: ID): Promise<Salvar<Vaga>>;
  /** Públicas: só as publicadas, da mais recente para a mais antiga */
  vagasPublicadas(): Promise<VagaPublica[]>;
  /** Página da vaga: publicada ou encerrada; rascunho ou inexistente = null */
  vagaPorSlug(slug: string): Promise<VagaPublica | null>;

  /** Só no modo demo: apaga tudo e recarrega os dados fictícios */
  restaurarDemo?(): Promise<void>;
}
