/**
 * Questionário das avaliações psicossociais e de liderança (NR-1). Perguntas "negativas" (concordar é ruim) têm o
 * cálculo invertido.
 *
 * DIMENSOES é o questionário INICIAL (versão 1). Depois, o RH edita em Painel interno > Configurações: cada
 * alteração cria uma nova versão, e cada ciclo guarda a versão que usou (os resultados de um ciclo são sempre
 * calculados com a versão dele). Perguntas nunca são apagadas, só desativadas (ativa: false): os ids ficam
 * gravados nas respostas.
 */

export type PerguntaQuestionario = { id: string; texto: string; negativa?: boolean; ativa?: boolean };
export type Dimensao = { id: string; nome: string; perguntas: PerguntaQuestionario[]; sobreLider?: boolean };

/** Escala de 1 a 5 */
export const ESCALA = ["Nunca", "Raramente", "Às vezes", "Frequentemente", "Sempre"] as const;

export const DIMENSOES: Dimensao[] = [
  {
    id: "carga", nome: "Carga de trabalho", perguntas: [
      { id: "carga_1", texto: "Consigo terminar minhas tarefas dentro do horário de trabalho." },
      { id: "carga_2", texto: "O ritmo de trabalho é intenso demais para o tempo disponível.", negativa: true },
      { id: "carga_3", texto: "Faço horas extras com frequência.", negativa: true },
    ],
  },
  {
    id: "autonomia", nome: "Autonomia", perguntas: [
      { id: "autonomia_1", texto: "Tenho liberdade para decidir como fazer meu trabalho." },
      { id: "autonomia_2", texto: "Posso dar opinião sobre mudanças que afetam meu setor." },
    ],
  },
  {
    id: "clareza", nome: "Clareza de função", perguntas: [
      { id: "clareza_1", texto: "Sei exatamente o que é esperado de mim." },
      { id: "clareza_2", texto: "Recebo orientações contraditórias de pessoas diferentes.", negativa: true },
    ],
  },
  {
    id: "apoio", nome: "Apoio dos colegas", perguntas: [
      { id: "apoio_1", texto: "Posso contar com meus colegas quando preciso de ajuda." },
      { id: "apoio_2", texto: "Existe um bom clima de convivência no meu setor." },
    ],
  },
  {
    id: "reconhecimento", nome: "Reconhecimento", perguntas: [
      { id: "reconhecimento_1", texto: "Meu trabalho é reconhecido." },
      { id: "reconhecimento_2", texto: "Sinto que tenho oportunidade de crescer aqui." },
    ],
  },
  {
    id: "respeito", nome: "Respeito e assédio", perguntas: [
      { id: "respeito_1", texto: "Sou tratado com respeito no trabalho." },
      { id: "respeito_2", texto: "Já presenciei ou sofri humilhações, gritos ou ameaças no trabalho.", negativa: true },
      { id: "respeito_3", texto: "Sinto que posso relatar um problema sem medo de retaliação." },
    ],
  },
  {
    id: "equilibrio", nome: "Equilíbrio e saúde", perguntas: [
      { id: "equilibrio_1", texto: "O trabalho me deixa esgotado no fim do dia.", negativa: true },
      { id: "equilibrio_2", texto: "Consigo descansar bem entre um turno e outro." },
    ],
  },
  {
    id: "lideranca", nome: "Liderança imediata", sobreLider: true, perguntas: [
      { id: "lideranca_1", texto: "Meu líder me trata com respeito." },
      { id: "lideranca_2", texto: "Meu líder dá retorno claro sobre meu trabalho." },
      { id: "lideranca_3", texto: "Meu líder está disponível quando preciso." },
      { id: "lideranca_4", texto: "Meu líder trata todos da equipe de forma justa." },
      { id: "lideranca_5", texto: "Meu líder me ajuda a resolver problemas." },
    ],
  },
];

export const COMENTARIO_MAX = 1000;
export const AVISO_COMENTARIO = "Evite escrever nomes ou detalhes que identifiquem você.";

/** Pergunta ativa (sem o campo, é ativa) */
export const perguntaAtiva = (p: PerguntaQuestionario) => p.ativa !== false;

/** O que o colaborador responde: só as perguntas ativas, e só as dimensões que ainda têm alguma */
export const questionarioAtivo = (dims: Dimensao[]): Dimensao[] =>
  dims.map((d) => ({ ...d, perguntas: d.perguntas.filter(perguntaAtiva) })).filter((d) => d.perguntas.length > 0);

/** Todas as perguntas de um questionário, com a dimensão */
export const perguntasDe = (dims: Dimensao[]) => dims.flatMap((d) => d.perguntas.map((p) => ({ ...p, dimensaoId: d.id })));

export const PERGUNTAS = DIMENSOES.flatMap((d) => d.perguntas.map((p) => ({ ...p, dimensaoId: d.id })));
export const PERGUNTA_POR_ID = new Map(PERGUNTAS.map((p) => [p.id, p]));
export const NOME_DIMENSAO: Record<string, string> = Object.fromEntries(DIMENSOES.map((d) => [d.id, d.nome]));
