/**
 * Dados fictícios do modo demo. Nomes e CPFs inventados (CPFs com dígitos verificadores válidos, só
 * para passar na validação). Usado apenas por demo-repo.ts e pelas dicas da tela de login no modo demo.
 */
import { digitosVerificadores } from "./cpf";
import { hoje, somarDias } from "./denuncia-regras";
import type { Categoria, Colaborador, Destino, EventoAuditoria, Lider, MensagemDenuncia, NotaInterna, Setor, StatusDenuncia, Unidade, UsuarioInterno } from "./types";

export const DEMO_SENHA = "demo1234";

export const UNIDADES: Unidade[] = [
  { id: "un_colonial", nome: "Hotel Colonial Iguaçu" },
  { id: "un_pousada", nome: "Pousada Cataratas" },
];

export const SETORES: Setor[] = [
  { id: "st_recepcao", nome: "Recepção" },
  { id: "st_governanca", nome: "Governança" },
  { id: "st_aeb", nome: "Alimentos e Bebidas" },
  { id: "st_manutencao", nome: "Manutenção" },
  { id: "st_adm", nome: "Administrativo" },
];

export const LIDERES: Lider[] = [
  { id: "ld_1", nome: "Marta Oliveira Campos", unidadeId: "un_colonial", setorId: "st_recepcao", cargo: "Supervisora de Recepção" },
  { id: "ld_2", nome: "Jorge Batista Lima", unidadeId: "un_colonial", setorId: "st_governanca", cargo: "Governante" },
  { id: "ld_3", nome: "Renata Souza Prado", unidadeId: "un_colonial", setorId: "st_aeb", cargo: "Maître" },
  { id: "ld_4", nome: "Paulo Henrique Dias", unidadeId: "un_colonial", setorId: "st_manutencao", cargo: "Chefe de Manutenção" },
  { id: "ld_5", nome: "Cláudia Ferreira Nunes", unidadeId: "un_pousada", setorId: "st_recepcao", cargo: "Gerente da Pousada" },
  { id: "ld_6", nome: "Ricardo Alves Moreira", unidadeId: "un_colonial", setorId: "st_adm", cargo: "Coordenador Administrativo" },
];

/** 5 colaboradores por líder, na unidade e no setor do líder */
const NOMES: [string, string][] = [
  ["Ana Paula Ribeiro", "Recepcionista"], ["Bruno Carvalho Silva", "Recepcionista"], ["Camila Duarte Rocha", "Recepcionista"],
  ["Diego Martins Costa", "Mensageiro"], ["Eduarda Lopes Pinto", "Recepcionista"],
  ["Fernanda Gomes Araújo", "Camareira"], ["Gabriel Teixeira Melo", "Auxiliar de Governança"], ["Helena Barros Cunha", "Camareira"],
  ["Igor Mendes Farias", "Auxiliar de Lavanderia"], ["Juliana Freitas Moura", "Camareira"],
  ["Kevin Almeida Santos", "Garçom"], ["Larissa Monteiro Reis", "Cozinheira"], ["Marcos Vieira Tavares", "Auxiliar de Cozinha"],
  ["Natália Correia Brito", "Garçonete"], ["Otávio Rezende Pires", "Barman"],
  ["Patrícia Cardoso Leal", "Auxiliar de Manutenção"], ["Rafael Nogueira Sales", "Eletricista"], ["Sabrina Castro Lemos", "Jardineira"],
  ["Thiago Moraes Franco", "Auxiliar de Manutenção"], ["Úrsula Pacheco Viana", "Piscineira"],
  ["Vanessa Ramos Queiroz", "Recepcionista"], ["Wagner Cavalcanti Luz", "Recepcionista"], ["Yasmin Fonseca Matos", "Camareira"],
  ["Alan Siqueira Prates", "Auxiliar de Manutenção"], ["Beatriz Coelho Antunes", "Copeira"],
  ["César Bastos Rangel", "Assistente Administrativo"], ["Daniela Peixoto Amaral", "Assistente de RH"], ["Elias Torres Guimarães", "Comprador"],
  ["Flávia Andrade Serpa", "Assistente Financeira"], ["Gustavo Neves Barreto", "Auxiliar de Almoxarifado"],
];

/** Sem senha ainda (primeiro acesso pendente) */
const SEM_SENHA = new Set([4, 15, 27]);

/** CPF fictício determinístico com dígitos verificadores válidos */
function cpfFicticio(i: number): string {
  const base = String(310_200_400 + i * 7_919).padStart(9, "0").slice(0, 9);
  return base + digitosVerificadores(base);
}

function admissao(i: number): string {
  const ano = 2018 + (i % 7);
  const mes = String(1 + ((i * 5) % 12)).padStart(2, "0");
  const dia = String(1 + ((i * 11) % 27)).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

export const COLABORADORES: Colaborador[] = NOMES.map(([nome, cargo], i) => {
  const lider = LIDERES[Math.floor(i / 5)];
  return {
    id: `cb_${String(i + 1).padStart(2, "0")}`,
    nome,
    cpf: cpfFicticio(i),
    unidadeId: lider.unidadeId,
    setorId: lider.setorId,
    cargo,
    liderId: lider.id,
    ativo: true,
    senhaDefinida: !SEM_SENHA.has(i),
    dataAdmissao: admissao(i),
  };
});

export const INTERNOS: UsuarioInterno[] = [
  { id: "in_rh", nome: "Equipe de RH", email: "rh@demo.com", papel: "rh" },
  { id: "in_dir", nome: "Diretoria", email: "diretoria@demo.com", papel: "diretoria" },
];

/** Dicas mostradas nas telas de login do modo demo */
export const DEMO_ACESSOS = {
  cpf: COLABORADORES[0].cpf,
  cpfPrimeiroAcesso: COLABORADORES[4].cpf,
  admissaoPrimeiroAcesso: COLABORADORES[4].dataAdmissao as string,
  rh: "rh@demo.com",
  diretoria: "diretoria@demo.com",
  senha: DEMO_SENHA,
};

/* ---------- Denúncias fictícias (datas relativas ao dia em que a demo é carregada) ---------- */


const ANO = new Date().getFullYear();
/** Denúncia concluída usada nas dicas de teste */
const PROTOCOLO_TESTE = `MRT-${ANO}-482913`;
const SENHA_TESTE = "K7MP3QXA";

export type DenunciaSeed = {
  id: string;
  protocolo: string;
  senha: string;
  categoria: Categoria;
  unidadeId: string | null;
  setorId: string | null;
  /** Quando aconteceu: dias atrás (null se não informado) ou "acontece com frequência" */
  quando: { diasAtras: number | null; frequente: boolean };
  descricao: string;
  envolvidos: string;
  testemunhas: string;
  destino: Destino;
  colaboradorId: string | null;
  /** [status, dias atrás] em ordem; o último é o status atual */
  historico: [StatusDenuncia, number][];
  /** Dias atrás da primeira ação da comissão (null: ainda sem retorno) */
  retorno: number | null;
  respostaFinal: string | null;
};

export const DENUNCIAS_SEED: DenunciaSeed[] = [
  {
    id: "dn_1", protocolo: `MRT-${ANO}-104527`, senha: "P4XH8RTM", categoria: "assedio_sexual", unidadeId: "un_colonial", setorId: "st_governanca",
    quando: { diasAtras: null, frequente: true },
    descricao: "Um colega faz comentários de cunho sexual sobre a aparência das camareiras durante o turno e já tentou contato físico sem consentimento na rouparia.",
    envolvidos: "Um colega do setor", testemunhas: "", destino: "diretoria", colaboradorId: null,
    historico: [["recebida", 2]], retorno: null, respostaFinal: null,
  },
  {
    id: "dn_2", protocolo: `MRT-${ANO}-218406`, senha: "W9CQ2NDF", categoria: "condutas_inadequadas", unidadeId: "un_pousada", setorId: "st_adm",
    quando: { diasAtras: 20, frequente: false },
    descricao: "Notas de compra de materiais com valores acima do praticado e fornecedores que não aparecem no cadastro. A situação envolve uma pessoa da gestão.",
    envolvidos: "Pessoa da gestão", testemunhas: "", destino: "diretoria", colaboradorId: null,
    historico: [["recebida", 15], ["em_analise", 13], ["em_apuracao", 8]], retorno: 13, respostaFinal: null,
  },
  {
    id: "dn_3", protocolo: `MRT-${ANO}-337150`, senha: "H3RV6KZB", categoria: "discriminacao", unidadeId: "un_pousada", setorId: "st_recepcao",
    quando: { diasAtras: 6, frequente: false },
    descricao: "Na escala de feriados, uma colega foi deixada de fora de forma recorrente e ouviu comentários sobre o sotaque e a origem dela na frente de hóspedes.",
    envolvidos: "", testemunhas: "Outros recepcionistas do turno da noite", destino: "rh", colaboradorId: null,
    historico: [["recebida", 5], ["em_analise", 3]], retorno: 3, respostaFinal: null,
  },
  {
    id: "dn_4", protocolo: `MRT-${ANO}-450862`, senha: "M2TJ7PYE", categoria: "seguranca_saude", unidadeId: "un_colonial", setorId: "st_manutencao",
    quando: { diasAtras: 4, frequente: false },
    descricao: "A escada de acesso à casa de máquinas da piscina está com degraus soltos e sem corrimão. Já houve um escorregão e ninguém se machucou por pouco.",
    envolvidos: "", testemunhas: "", destino: "rh_diretoria", colaboradorId: "cb_01",
    historico: [["recebida", 4], ["em_analise", 2]], retorno: 2, respostaFinal: null,
  },
  {
    id: "dn_5", protocolo: `MRT-${ANO}-561734`, senha: "B8NE4GQW", categoria: "riscos_psicossociais", unidadeId: "un_colonial", setorId: "st_aeb",
    quando: { diasAtras: null, frequente: true },
    descricao: "Nas últimas semanas a equipe do restaurante tem feito jornadas seguidas de mais de 12 horas, sem folga na semana, e há pessoas passando mal no fim do turno.",
    envolvidos: "", testemunhas: "", destino: "rh_diretoria", colaboradorId: null,
    historico: [["recebida", 9]], retorno: null, respostaFinal: null,
  },
  {
    id: "dn_6", protocolo: PROTOCOLO_TESTE, senha: SENHA_TESTE, categoria: "assedio_moral", unidadeId: "un_colonial", setorId: "st_recepcao",
    quando: { diasAtras: 45, frequente: false },
    descricao: "Cobranças em tom agressivo e exposição de erros na frente da equipe e de hóspedes durante a passagem de turno, com ameaças veladas de demissão.",
    envolvidos: "", testemunhas: "Equipe do turno da manhã", destino: "rh_diretoria", colaboradorId: null,
    historico: [["recebida", 40], ["em_analise", 37], ["em_apuracao", 30], ["concluida", 20]], retorno: 37,
    respostaFinal: "A apuração confirmou a situação relatada. A liderança envolvida recebeu orientação formal e passou por treinamento sobre comunicação respeitosa, e a passagem de turno foi reorganizada. Obrigado por usar o canal.",
  },
];

/** Converte o seed em datas reais a partir de hoje (no seed, as datas são "dias atrás") */
export function seedDenunciasEmDatas(agora = hoje()) {
  const dia = (n: number) => somarDias(agora, -n);
  return DENUNCIAS_SEED.map((d) => {
    return {
      ...d,
      quando: { data: d.quando.diasAtras === null ? null : dia(d.quando.diasAtras), frequente: d.quando.frequente },
      historico: d.historico.map(([status, n]) => ({ status, data: dia(n) })),
      criadaEm: dia(d.historico[0][1]),
      status: d.historico[d.historico.length - 1][0],
      primeiroRetornoEm: d.retorno === null ? null : dia(d.retorno),
      encerradaEm: ["concluida", "arquivada"].includes(d.historico[d.historico.length - 1][0]) ? dia(d.historico[d.historico.length - 1][1]) : null,
    };
  });
}

/** Mensagens, notas internas e auditoria fictícias (dias atrás) */
export const MENSAGENS_SEED: (Omit<MensagemDenuncia, "id" | "criadaEm"> & { dias: number })[] = [
  { denunciaId: "dn_3", autor: "comissao", texto: "Recebemos sua manifestação. Você saberia dizer desde quando a escala de feriados vem sendo feita dessa forma?", dias: 3 },
  { denunciaId: "dn_3", autor: "denunciante", texto: "Desde o começo do ano, pelo menos nas últimas três escalas.", dias: 2 },
  { denunciaId: "dn_4", autor: "comissao", texto: "Obrigado, Ana. A manutenção já isolou a escada e o reparo foi solicitado. Avisaremos quando estiver concluído.", dias: 2 },
  { denunciaId: "dn_6", autor: "comissao", texto: "Sua manifestação está em análise. As situações aconteceram em dias específicos que você consegue informar?", dias: 37 },
  { denunciaId: "dn_6", autor: "denunciante", texto: "Principalmente às segundas e sextas, na troca das 14h.", dias: 36 },
];

export const NOTAS_SEED: (Omit<NotaInterna, "id" | "em"> & { dias: number })[] = [
  { denunciaId: "dn_2", autorNome: "Diretoria", texto: "Solicitada à contabilidade a relação de notas dos últimos seis meses. Não envolver a gestão da unidade.", dias: 8 },
  { denunciaId: "dn_6", autorNome: "Equipe de RH", texto: "Conversa com duas testemunhas realizada. Relatos convergem com a manifestação.", dias: 28 },
];

export const AUDITORIA_SEED: (Omit<EventoAuditoria, "id" | "em"> & { dias: number })[] = [
  { denunciaId: "dn_2", usuarioNome: "Diretoria", papel: "diretoria", acao: "abriu", detalhe: "Abriu a manifestação", dias: 14 },
  { denunciaId: "dn_2", usuarioNome: "Diretoria", papel: "diretoria", acao: "status", detalhe: "De Recebida para Em análise. Justificativa: início da verificação das notas.", dias: 13 },
  { denunciaId: "dn_2", usuarioNome: "Diretoria", papel: "diretoria", acao: "status", detalhe: "De Em análise para Em apuração. Justificativa: indícios suficientes para apurar.", dias: 8 },
  { denunciaId: "dn_3", usuarioNome: "Equipe de RH", papel: "rh", acao: "abriu", detalhe: "Abriu a manifestação", dias: 3 },
  { denunciaId: "dn_3", usuarioNome: "Equipe de RH", papel: "rh", acao: "status", detalhe: "De Recebida para Em análise. Justificativa: precisamos de mais detalhes.", dias: 3 },
  { denunciaId: "dn_6", usuarioNome: "Equipe de RH", papel: "rh", acao: "status", detalhe: "De Em apuração para Concluída. Justificativa: apuração encerrada com medidas aplicadas.", dias: 20 },
];

export const DEMO_DENUNCIA = { protocolo: PROTOCOLO_TESTE, senha: SENHA_TESTE };
