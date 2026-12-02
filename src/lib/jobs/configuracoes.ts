/**
 * Configurações do RH (Painel interno > Configurações): regras que não dependem do backend, usadas pelo modo demo e
 * pelo servidor (Supabase). Só o RH altera; a Diretoria só vê. Toda alteração entra no histórico (quem, quando, o
 * que mudou).
 *
 * - Privacidade: encarregado de dados e prazos de guarda. Aparecem no Aviso de Privacidade (/jobs/privacidade);
 *   qualquer mudança sobe a versão do aviso (1.0 → 1.1) e o colaborador dá ciência de novo no próximo acesso.
 * - Canal de Ética: prazos do primeiro retorno e da conclusão (indicador "Atrasada").
 * - Questionário: cada alteração cria uma versão nova; bloqueado com ciclo aberto.
 */
import { PRAZO_CONCLUSAO_DIAS, PRAZO_RETORNO_DIAS } from "./denuncia-regras";
import { DIMENSOES, type Dimensao } from "./questionario";
import type { Data, ID } from "./types";

export type ConfigPrivacidade = {
  encarregadoNome: string;
  encarregadoEmail: string;
  /** Guarda do cadastro após o desligamento, em anos */
  guardaCadastroAnos: number;
  /** Guarda de avaliações e denúncias após a conclusão, em anos */
  guardaAvaliacoesAnos: number;
};
export type ConfigCanal = { prazoRetornoDias: number; prazoConclusaoDias: number };

/** Nada aqui é sigiloso: também é lido sem login (Aviso de Privacidade e confirmação da denúncia) */
export type Configuracoes = ConfigPrivacidade & ConfigCanal & {
  /** Versão do Aviso de Privacidade em vigor (ex.: "1.0") */
  avisoVersao: string;
  /** Data da versão em vigor */
  avisoVersaoEm: Data;
};

export type QuestionarioVersao = { versao: number; dimensoes: Dimensao[]; criadaEm: string };

export type SecaoConfig = "privacidade" | "canal" | "questionario";
export const NOME_SECAO: Record<SecaoConfig, string> = { privacidade: "Privacidade", canal: "Canal de Ética", questionario: "Questionário" };
export type Mudanca = { campo: string; de: string | null; para: string | null };
/** Histórico: data e hora (é o RH alterando configurações, não dado de colaborador) */
export type RegistroConfig = { id: ID; em: string; usuarioNome: string; secao: SecaoConfig; mudancas: Mudanca[] };

/** O que a seção Configurações mostra */
export type PainelConfiguracoes = {
  config: Configuracoes;
  questionario: QuestionarioVersao;
  /** Título do ciclo aberto (o questionário não pode ser editado enquanto houver um) */
  cicloAberto: string | null;
  historico: RegistroConfig[];
};

/* ---------- Valores iniciais (seed real e demo) ---------- */

export const AVISO_VERSAO_INICIAL = "1.0";
export const AVISO_DATA_INICIAL: Data = "2026-12-02";

export const CONFIG_INICIAL: Configuracoes = {
  encarregadoNome: "Setor de Recursos Humanos",
  encarregadoEmail: "rh@meritumhoteis.com.br",
  guardaCadastroAnos: 5,
  guardaAvaliacoesAnos: 5,
  prazoRetornoDias: PRAZO_RETORNO_DIAS,
  prazoConclusaoDias: PRAZO_CONCLUSAO_DIAS,
  avisoVersao: AVISO_VERSAO_INICIAL,
  avisoVersaoEm: AVISO_DATA_INICIAL,
};

/** Versão 1 do questionário: as perguntas de questionario.ts, com os campos explícitos */
export const QUESTIONARIO_INICIAL: Dimensao[] = normalizar(DIMENSOES);

export function normalizar(dims: Dimensao[]): Dimensao[] {
  return dims.map((d) => ({
    id: d.id, nome: d.nome, ...(d.sobreLider ? { sobreLider: true } : {}),
    perguntas: d.perguntas.map((p) => ({ id: p.id, texto: p.texto, negativa: !!p.negativa, ativa: p.ativa !== false })),
  }));
}

/* ---------- Textos ---------- */

export const anos = (n: number) => `${n} ${n === 1 ? "ano" : "anos"}`;
export const dias = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
/** "2026-12-02" → "dezembro de 2026" */
export const mesAno = (data: Data) => `${MESES[Number(data.slice(5, 7)) - 1] ?? ""} de ${data.slice(0, 4)}`;

/** "1.0" → "1.1"; "1.9" → "1.10" */
export function proximaVersaoAviso(v: string): string {
  const [maior, menor] = v.split(".").map(Number);
  return `${Number.isFinite(maior) ? maior : 1}.${(Number.isFinite(menor) ? menor : 0) + 1}`;
}

/* ---------- Validação (os argumentos podem vir da rede: tudo é conferido) ---------- */

type Ok<T> = { ok: true; valor: T } | { ok: false; erro: string };
const inteiro = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validarPrivacidade(d: unknown): Ok<ConfigPrivacidade> {
  const o = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
  const encarregadoNome = typeof o.encarregadoNome === "string" ? o.encarregadoNome.trim().replace(/\s+/g, " ") : "";
  const encarregadoEmail = typeof o.encarregadoEmail === "string" ? o.encarregadoEmail.trim().toLowerCase() : "";
  const guardaCadastroAnos = inteiro(o.guardaCadastroAnos), guardaAvaliacoesAnos = inteiro(o.guardaAvaliacoesAnos);
  if (encarregadoNome.length < 2 || encarregadoNome.length > 200) return { ok: false, erro: "Informe o nome do encarregado de dados." };
  if (!EMAIL.test(encarregadoEmail) || encarregadoEmail.length > 200) return { ok: false, erro: "Informe um e-mail válido para o encarregado." };
  for (const n of [guardaCadastroAnos, guardaAvaliacoesAnos]) {
    if (!Number.isInteger(n) || n < 1 || n > 50) return { ok: false, erro: "Os prazos de guarda devem ser de 1 a 50 anos." };
  }
  return { ok: true, valor: { encarregadoNome, encarregadoEmail, guardaCadastroAnos, guardaAvaliacoesAnos } };
}

export function validarCanal(d: unknown): Ok<ConfigCanal> {
  const o = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
  const prazoRetornoDias = inteiro(o.prazoRetornoDias), prazoConclusaoDias = inteiro(o.prazoConclusaoDias);
  if (!Number.isInteger(prazoRetornoDias) || prazoRetornoDias < 1 || prazoRetornoDias > 365) return { ok: false, erro: "O prazo do primeiro retorno deve ser de 1 a 365 dias." };
  if (!Number.isInteger(prazoConclusaoDias) || prazoConclusaoDias < 1 || prazoConclusaoDias > 730) return { ok: false, erro: "O prazo de conclusão deve ser de 1 a 730 dias." };
  if (prazoConclusaoDias < prazoRetornoDias) return { ok: false, erro: "O prazo de conclusão não pode ser menor que o do primeiro retorno." };
  return { ok: true, valor: { prazoRetornoDias, prazoConclusaoDias } };
}

/* ---------- Diferenças (o que entra no histórico) ---------- */

export function mudancasPrivacidade(a: ConfigPrivacidade, b: ConfigPrivacidade): Mudanca[] {
  const m: Mudanca[] = [];
  if (a.encarregadoNome !== b.encarregadoNome) m.push({ campo: "Encarregado de dados", de: a.encarregadoNome, para: b.encarregadoNome });
  if (a.encarregadoEmail !== b.encarregadoEmail) m.push({ campo: "E-mail do encarregado", de: a.encarregadoEmail, para: b.encarregadoEmail });
  if (a.guardaCadastroAnos !== b.guardaCadastroAnos) m.push({ campo: "Guarda do cadastro após o desligamento", de: anos(a.guardaCadastroAnos), para: anos(b.guardaCadastroAnos) });
  if (a.guardaAvaliacoesAnos !== b.guardaAvaliacoesAnos) m.push({ campo: "Guarda de avaliações e denúncias", de: anos(a.guardaAvaliacoesAnos), para: anos(b.guardaAvaliacoesAnos) });
  return m;
}

export function mudancasCanal(a: ConfigCanal, b: ConfigCanal): Mudanca[] {
  const m: Mudanca[] = [];
  if (a.prazoRetornoDias !== b.prazoRetornoDias) m.push({ campo: "Prazo do primeiro retorno", de: dias(a.prazoRetornoDias), para: dias(b.prazoRetornoDias) });
  if (a.prazoConclusaoDias !== b.prazoConclusaoDias) m.push({ campo: "Prazo de conclusão", de: dias(a.prazoConclusaoDias), para: dias(b.prazoConclusaoDias) });
  return m;
}

/* ---------- Questionário ---------- */

export const PERGUNTA_TEXTO_MIN = 5;
export const PERGUNTA_TEXTO_MAX = 300;
const PERGUNTAS_POR_DIMENSAO_MAX = 30;

/** O que a tela manda: perguntas existentes (com id) e novas (sem id), por dimensão, na ordem */
export type PerguntaEditada = { id?: string | null; texto: string; negativa: boolean; ativa: boolean };
export type DimensaoEditada = { id: string; perguntas: PerguntaEditada[] };

/**
 * Confere a edição contra o questionário atual e monta a nova versão. As dimensões (ids, nomes, ordem) não mudam;
 * perguntas não podem ser apagadas (só desativadas); novas perguntas ganham o id "<dimensão>_<n>" (nunca reusado,
 * porque nenhuma pergunta some do questionário). Devolve também as mudanças para o histórico.
 */
export function validarQuestionario(editado: unknown, atual: Dimensao[]): Ok<{ dimensoes: Dimensao[]; mudancas: Mudanca[] }> {
  if (!Array.isArray(editado) || editado.length !== atual.length) return { ok: false, erro: "Questionário inválido." };
  const mudancas: Mudanca[] = [];
  const dimensoes: Dimensao[] = [];
  for (let i = 0; i < atual.length; i++) {
    const dim = atual[i];
    const ed = editado[i] as Partial<DimensaoEditada> | null;
    if (!ed || ed.id !== dim.id || !Array.isArray(ed.perguntas) || ed.perguntas.length > PERGUNTAS_POR_DIMENSAO_MAX) return { ok: false, erro: "Questionário inválido." };
    const existentes = new Map(dim.perguntas.map((p) => [p.id, p]));
    const vistos = new Set<string>();
    let proximo = Math.max(0, ...dim.perguntas.map((p) => Number(p.id.slice(dim.id.length + 1)) || 0)) + 1;
    const perguntas = [];
    for (const raw of ed.perguntas as unknown[]) {
      const p = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
      const texto = typeof p.texto === "string" ? p.texto.trim().replace(/\s+/g, " ") : "";
      if (texto.length < PERGUNTA_TEXTO_MIN || texto.length > PERGUNTA_TEXTO_MAX) return { ok: false, erro: `Cada pergunta precisa ter de ${PERGUNTA_TEXTO_MIN} a ${PERGUNTA_TEXTO_MAX} caracteres (${dim.nome}).` };
      const negativa = p.negativa === true, ativa = p.ativa !== false;
      const antes = typeof p.id === "string" ? existentes.get(p.id) : undefined;
      if (typeof p.id === "string" && p.id && !antes) return { ok: false, erro: "Questionário inválido." };
      if (antes) {
        if (vistos.has(antes.id)) return { ok: false, erro: "Questionário inválido." };
        vistos.add(antes.id);
        const rot = `Pergunta ${antes.id} (${dim.nome})`;
        if (antes.texto !== texto) mudancas.push({ campo: `${rot}: texto`, de: antes.texto, para: texto });
        if (!!antes.negativa !== negativa) mudancas.push({ campo: `${rot}: negativa`, de: antes.negativa ? "Sim" : "Não", para: negativa ? "Sim" : "Não" });
        if ((antes.ativa !== false) !== ativa) mudancas.push({ campo: rot, de: antes.ativa !== false ? "Ativa" : "Desativada", para: ativa ? "Ativa" : "Desativada" });
        perguntas.push({ id: antes.id, texto, negativa, ativa });
      } else {
        const id = `${dim.id}_${proximo++}`;
        mudancas.push({ campo: `Nova pergunta ${id} (${dim.nome})`, de: null, para: negativa ? `${texto} (negativa)` : texto });
        perguntas.push({ id, texto, negativa, ativa: true });
      }
    }
    if (vistos.size !== existentes.size) return { ok: false, erro: "Perguntas não podem ser excluídas: desative as que não devem mais aparecer." };
    if (!perguntas.some((p) => p.ativa)) return { ok: false, erro: `"${dim.nome}" precisa de ao menos uma pergunta ativa.` };
    dimensoes.push({ id: dim.id, nome: dim.nome, ...(dim.sobreLider ? { sobreLider: true } : {}), perguntas });
  }
  if (!mudancas.length) return { ok: false, erro: "Nenhuma alteração para salvar." };
  return { ok: true, valor: { dimensoes, mudancas } };
}

export const ERRO_CICLO_ABERTO = "Há um ciclo de avaliação aberto: o questionário só pode ser alterado depois que ele for encerrado.";
