/**
 * Dados fictícios do modo demo. Nomes e CPFs inventados (CPFs com dígitos verificadores válidos, só
 * para passar na validação). Usado apenas por demo-repo.ts e pelas dicas da tela de login no modo demo.
 */
import { digitosVerificadores } from "./cpf";
import { hoje, somarDias } from "./denuncia-regras";
import { PERGUNTAS } from "./questionario";
import type {
  Acao, Categoria, Ciclo, Colaborador, ComentarioAvaliacao, Destino, EventoAuditoria, ID, Lider, MensagemDenuncia, NotaInterna,
  Participacao, Resposta, Setor, StatusDenuncia, Unidade, UsuarioInterno, Vaga,
} from "./types";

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

/**
 * Ainda não ativaram o acesso: importados sem CPF (como a planilha real), cada um com um código de ativação
 * conhecido na demo (CODIGOS_DEMO). O de índice 4 é o do botão "Primeiro acesso" da tela de login.
 */
const SEM_SENHA = new Set([4, 15, 27]);
export const CODIGOS_DEMO: Record<ID, string> = { cb_05: "MRT247", cb_16: "PQW358", cb_28: "KHN629" };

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
    cpf: SEM_SENHA.has(i) ? null : cpfFicticio(i),
    unidadeId: lider.unidadeId,
    setorId: lider.setorId,
    cargo,
    liderId: lider.id,
    ativo: true,
    senhaDefinida: !SEM_SENHA.has(i),
    dataAdmissao: admissao(i),
    codigoExpiraEm: null,
  };
});

export const INTERNOS: UsuarioInterno[] = [
  { id: "in_rh", nome: "Equipe de RH", email: "rh@demo.com", papel: "rh" },
  { id: "in_dir", nome: "Diretoria", email: "diretoria@demo.com", papel: "diretoria" },
];

/** Dicas mostradas nas telas de login do modo demo */
export const DEMO_ACESSOS = {
  cpf: COLABORADORES[0].cpf as string,
  /** Código de ativação do primeiro acesso (Eduarda, Recepção) */
  codigoPrimeiroAcesso: CODIGOS_DEMO.cb_05,
  nomePrimeiroAcesso: COLABORADORES[4].nome,
  /** CPF fictício válido e livre, para o primeiro acesso da demo */
  cpfNovo: "52998224725",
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

/* ---------- Avaliações e ações de melhoria fictícias ---------- */

/**
 * Quem respondeu o ciclo encerrado: 26 de 30. Paulo (Manutenção) fica com só 3 respostas para demonstrar o resultado
 * oculto. Com 26 respostas em 6 equipes de 5, outras duas equipes também ficam com 4 (e ocultas): é aritmética.
 */
const NAO_RESPONDERAM_ENCERRADO = new Set(["cb_08", "cb_17", "cb_19", "cb_29"]);
/** Já responderam o ciclo aberto (a Ana, cb_01, ainda não) */
const RESPONDERAM_ABERTO = ["cb_03", "cb_05", "cb_07", "cb_10", "cb_12", "cb_14", "cb_22", "cb_24", "cb_26"];

/** Nota alvo (0 a 100) por dimensão; liderança varia por líder */
const ALVO_ENCERRADO: Record<string, number> = { carga: 40, autonomia: 72, clareza: 63, apoio: 80, reconhecimento: 62, respeito: 66, equilibrio: 45, lideranca: 74 };
const ALVO_ABERTO: Record<string, number> = { carga: 48, autonomia: 74, clareza: 70, apoio: 79, reconhecimento: 62, respeito: 68, equilibrio: 51, lideranca: 76 };
const LIDERANCA_POR_LIDER: Record<string, number> = { ld_1: 84, ld_3: 30, ld_6: 68 };

/** Gerador pseudoaleatório com semente (mesmo resultado a cada carga da demo) */
function sorteio(semente: number) {
  let t = semente >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** Valor de 1 a 5 em torno da nota alvo (perguntas negativas no sentido inverso) */
function valorPara(alvo: number, negativa: boolean, aleatorio: () => number): number {
  const base = negativa ? 5 - (4 * alvo) / 100 : 1 + (4 * alvo) / 100;
  const ruido = aleatorio() < 0.2 ? -1 : aleatorio() > 0.8 ? 1 : 0;
  return Math.min(5, Math.max(1, Math.round(base + ruido)));
}

const COMENTARIOS_SEED: { colaboradorId: string; texto: string }[] = [
  { colaboradorId: "cb_12", texto: "A escala do restaurante nos fins de semana está pesada, quase sempre falta gente." },
  { colaboradorId: "cb_02", texto: "Gosto muito da equipe, a gente se ajuda bastante." },
  { colaboradorId: "cb_06", texto: "Seria bom ter mais retorno sobre o nosso desempenho." },
  { colaboradorId: "cb_09", texto: "Às vezes chegam pedidos diferentes da recepção e da governança para a mesma tarefa." },
  { colaboradorId: "cb_23", texto: "Falta tempo de descanso entre o turno da noite e o da manhã." },
  { colaboradorId: "cb_27", texto: "O treinamento de quem chega poderia ser mais organizado." },
];

/** Ciclos, participações, respostas (sem colaboradorId) e comentários, com datas a partir de hoje */
export function seedAvaliacoes(agora = hoje()) {
  const dia = (n: number) => somarDias(agora, n);
  const ciclos: Ciclo[] = [
    { id: "ci_2026_2", titulo: "2026 · 2º semestre", inicio: dia(-80), fim: dia(-50), unidadeIds: ["un_colonial", "un_pousada"], status: "encerrado", questionarioVersao: 1 },
    { id: "ci_2027_1", titulo: "2027 · 1º semestre", inicio: dia(-5), fim: dia(25), unidadeIds: ["un_colonial", "un_pousada"], status: "aberto", questionarioVersao: 1 },
  ];
  const participacoes: Participacao[] = [];
  const respostas: Resposta[] = [];
  let n = 0;
  const responder = (ciclo: Ciclo, c: Colaborador, alvo: Record<string, number>, quando: number, semente: number) => {
    const aleatorio = sorteio(semente);
    const data = dia(quando);
    participacoes.push({ cicloId: ciclo.id, colaboradorId: c.id, data });
    for (const p of PERGUNTAS) {
      const meta = p.dimensaoId === "lideranca" && c.liderId && LIDERANCA_POR_LIDER[c.liderId] !== undefined ? LIDERANCA_POR_LIDER[c.liderId] : alvo[p.dimensaoId];
      // A resposta não leva colaboradorId nem data: só o ciclo, líder, unidade e setor
      respostas.push({ id: `rs_${++n}`, cicloId: ciclo.id, liderId: c.liderId, unidadeId: c.unidadeId, setorId: c.setorId, perguntaId: p.id, valor: valorPara(meta, !!p.negativa, aleatorio) });
    }
  };
  COLABORADORES.forEach((c, i) => {
    if (!NAO_RESPONDERAM_ENCERRADO.has(c.id)) responder(ciclos[0], c, ALVO_ENCERRADO, -78 + (i % 25), 1000 + i);
  });
  RESPONDERAM_ABERTO.forEach((id, i) => {
    const c = COLABORADORES.find((x) => x.id === id)!;
    responder(ciclos[1], c, ALVO_ABERTO, -4 + (i % 4), 5000 + i);
  });
  const comentarios: ComentarioAvaliacao[] = COMENTARIOS_SEED.map(({ colaboradorId, texto }, i) => {
    const c = COLABORADORES.find((x) => x.id === colaboradorId)!;
    return { id: `cm_${i + 1}`, cicloId: "ci_2026_2", liderId: c.liderId, unidadeId: c.unidadeId, setorId: c.setorId, texto };
  });
  return { ciclos, participacoes, respostas, comentarios };
}

export const ACOES_SEED: Acao[] = [
  { id: "ac_1", titulo: "Comunicação entre áreas", dimensaoId: "clareza", unidadeId: "un_colonial", responsavel: "Ricardo Alves Moreira", prazo: null, status: "em_andamento", publicada: true },
  { id: "ac_2", titulo: "Reconhecimento e feedback", dimensaoId: "reconhecimento", unidadeId: null, responsavel: "Equipe de RH", prazo: null, status: "planejada", publicada: true },
  { id: "ac_3", titulo: "Revisão das escalas do restaurante", dimensaoId: "carga", unidadeId: "un_colonial", responsavel: "Renata Souza Prado", prazo: null, status: "em_andamento", publicada: false },
  { id: "ac_4", titulo: "Pausas e descanso entre turnos", dimensaoId: "equilibrio", unidadeId: null, responsavel: "Equipe de RH", prazo: null, status: "planejada", publicada: false },
];

/* ---------- Vagas fictícias (3 publicadas e 1 rascunho) ---------- */

export function seedVagas(agora = hoje()): Vaga[] {
  const dia = (n: number) => somarDias(agora, n);
  const email = "rh@meritumhoteis.com.br";
  return [
    {
      id: "vg_1", slug: "recepcionista-hotel-colonial-iguacu", titulo: "Recepcionista", unidadeId: "un_colonial", setorId: "st_recepcao", contrato: "CLT",
      jornada: "Escala 6x1, das 14h às 22h",
      descricao: "Atendimento a hóspedes na chegada e na saída, reservas por telefone e WhatsApp e apoio às demais áreas do hotel para que a estadia seja tranquila do começo ao fim.",
      requisitos: ["Ensino médio completo", "Experiência com atendimento ao público", "Espanhol ou inglês para conversação", "Disponibilidade para fins de semana e feriados"],
      beneficios: ["Vale transporte", "Refeição no local", "Plano de saúde após o período de experiência", "Hospedagem com desconto nas propriedades Méritum"],
      email, status: "publicada", criadaEm: dia(-12), publicadaEm: dia(-10), encerradaEm: null,
    },
    {
      id: "vg_2", slug: "camareira-pousada-cataratas", titulo: "Camareira", unidadeId: "un_pousada", setorId: "st_governanca", contrato: "CLT",
      jornada: "Escala 6x1, das 7h às 15h20",
      descricao: "Arrumação e limpeza dos apartamentos e das áreas comuns da pousada, seguindo o padrão de qualidade da Méritum e cuidando dos detalhes que o hóspede percebe.",
      requisitos: ["Experiência em hotelaria ou limpeza", "Atenção aos detalhes", "Disponibilidade para fins de semana"],
      beneficios: ["Vale transporte", "Refeição no local", "Cesta básica"],
      email, status: "publicada", criadaEm: dia(-8), publicadaEm: dia(-6), encerradaEm: null,
    },
    {
      id: "vg_3", slug: "garcom-hotel-colonial-iguacu", titulo: "Garçom", unidadeId: "un_colonial", setorId: "st_aeb", contrato: "Temporário",
      jornada: "Escala 6x1, almoço e jantar (dezembro a fevereiro)",
      descricao: "Atendimento no restaurante Villa Colonial durante a alta temporada: montagem do salão, serviço de mesa e de buffet e atendimento a eventos.",
      requisitos: ["Experiência como garçom ou garçonete", "Boa comunicação", "Disponibilidade à noite e nos fins de semana"],
      beneficios: ["Vale transporte", "Refeição no local", "Gorjeta dividida entre a equipe"],
      email, status: "publicada", criadaEm: dia(-4), publicadaEm: dia(-3), encerradaEm: null,
    },
    {
      id: "vg_4", slug: "auxiliar-de-manutencao-hotel-colonial-iguacu", titulo: "Auxiliar de manutenção", unidadeId: "un_colonial", setorId: "st_manutencao", contrato: "CLT",
      jornada: "Escala 5x2, das 8h às 17h",
      descricao: "Manutenção preventiva e corretiva das instalações do hotel: elétrica, hidráulica, pintura e cuidados com a área da piscina.",
      requisitos: ["Experiência com manutenção predial", "Curso de NR10 é um diferencial"],
      beneficios: ["Vale transporte", "Refeição no local", "Plano de saúde após o período de experiência"],
      email, status: "rascunho", criadaEm: dia(-1), publicadaEm: null, encerradaEm: null,
    },
  ];
}
