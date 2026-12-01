import type {
  Colaborador, ColaboradorInput, Data, Denuncia, FiltroColaboradores, ID, Lider, NovaDenuncia,
  PerfilColaborador, Resumo, SessaoColaborador, SessaoInterna, Setor, Unidade,
} from "./types";

export type LoginColaboradorResultado =
  | { ok: true; sessao: SessaoColaborador }
  /** Mesmo motivo para CPF inexistente, senha errada ou cadastro inativo: a tela mostra uma mensagem genérica */
  | { ok: false; motivo: "invalido" }
  /** CPF ativo que ainda não criou senha: a tela vai para "Primeiro acesso" */
  | { ok: false; motivo: "primeiro_acesso" };

export type Salvar<T> = { ok: true; valor: T } | { ok: false; erro: string };

/**
 * Contrato entre as telas de Carreiras e o backend. As telas só usam esta interface (nunca o
 * localStorage nem o cliente do Supabase direto). Trocar de backend = escrever outra implementação.
 *
 * Permissões ficam AQUI (no Supabase, nas políticas RLS): só o RH altera cadastros; a Diretoria só lê.
 */
export interface JobsRepo {
  /* Colaborador */
  loginColaborador(cpf: string, senha: string): Promise<LoginColaboradorResultado>;
  /** Primeiro acesso: confere a data de admissão e cria a senha. Já deixa a pessoa logada. */
  definirSenha(cpf: string, dataAdmissao: Data, senha: string): Promise<{ ok: true; sessao: SessaoColaborador } | { ok: false }>;
  sessaoColaborador(): Promise<SessaoColaborador | null>;
  meuPerfil(): Promise<PerfilColaborador | null>;
  sairColaborador(): Promise<void>;

  /* Usuários internos (RH e Diretoria) */
  loginInterno(email: string, senha: string): Promise<SessaoInterna | null>;
  sessaoInterna(): Promise<SessaoInterna | null>;
  sairInterno(): Promise<void>;

  /* Cadastros (leitura: RH e Diretoria; escrita: só RH) */
  listarUnidades(): Promise<Unidade[]>;
  listarSetores(): Promise<Setor[]>;
  listarLideres(): Promise<Lider[]>;
  listarColaboradores(filtro?: FiltroColaboradores): Promise<Colaborador[]>;
  /** Sem id cria, com id edita */
  salvarColaborador(dados: ColaboradorInput & { id?: ID }): Promise<Salvar<Colaborador>>;
  definirAtivo(id: ID, ativo: boolean): Promise<Salvar<Colaborador>>;
  /** Linhas já validadas na prévia; o repositório confere de novo (CPF válido e sem duplicidade) */
  importarColaboradores(linhas: ColaboradorInput[]): Promise<{ importados: number; erros: { linha: number; erro: string }[] }>;
  resumo(): Promise<Resumo>;

  /* Canal de Ética (telas na próxima etapa) */
  criarDenuncia(dados: NovaDenuncia): Promise<{ protocolo: string }>;
  buscarDenunciaPorProtocolo(protocolo: string): Promise<Denuncia | null>;

  /** Só no modo demo: apaga tudo e recarrega os dados fictícios */
  restaurarDemo?(): Promise<void>;
}
