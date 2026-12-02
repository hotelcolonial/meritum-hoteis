/**
 * Implementação do JobsRepo para o NAVEGADOR no modo Supabase: cada método chama POST /api/jobs/[metodo] no próprio
 * site. O navegador nunca fala com o Supabase e nunca vê chaves; a sessão fica num cookie httpOnly que o
 * JavaScript não lê. Sem restaurarDemo (só existe no modo demo).
 */
import type { JobsRepo } from "./repo";

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export const METODOS = [
  "loginColaborador", "conferirCodigoAtivacao", "ativarConta", "trocarSenhaColaborador", "sessaoColaborador", "meuPerfil", "sairColaborador",
  "loginInterno", "trocarSenhaInterna", "sessaoInterna", "sairInterno",
  "listarUnidades", "listarSetores", "listarLideres", "salvarLider", "listarColaboradores", "salvarColaborador", "definirAtivo",
  "redefinirSenhaColaborador", "importarColaboradores", "gerarCodigoAtivacao", "resumo",
  "criarDenuncia", "acompanharDenuncia", "responderComoDenunciante", "minhasDenuncias", "responderMinhaDenuncia",
  "listarDenuncias", "abrirDenuncia", "mudarStatus", "enviarMensagemComissao", "adicionarNotaInterna",
  "minhaAvaliacao", "responderAvaliacao", "listarCiclos", "criarCiclo", "abrirCiclo", "encerrarCiclo", "participacao", "resultados",
  "resultadosLideranca", "relatorioPorUnidade",
  "configuracoesPublicas", "configuracoes", "salvarPrivacidade", "salvarPrazosCanal", "salvarQuestionario", "salvarCargos",
  "listarAcoes", "salvarAcao", "acoesPublicadas",
  "listarVagas", "salvarVaga", "publicarVaga", "despublicarVaga", "encerrarVaga", "vagasPublicadas", "vagaPorSlug",
] as const satisfies readonly (keyof JobsRepo)[];

/** fetchFn e base: os testes passam a rota direto, sem servidor */
export function criarHttpRepo(fetchFn: Fetch = (u, i) => fetch(u, i), base = ""): JobsRepo {
  const chamar = async (metodo: string, args: unknown[]) => {
    const r = await fetchFn(`${base}/api/jobs/${metodo}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      cache: "no-store",
      body: JSON.stringify(args),
    });
    let corpo: { r?: unknown; erro?: string } = {};
    try {
      corpo = await r.json();
    } catch {}
    if (!r.ok || corpo.erro) throw new Error(corpo.erro || "Não foi possível concluir agora. Tente de novo.");
    return corpo.r;
  };
  return Object.fromEntries(METODOS.map((m) => [m, (...args: unknown[]) => chamar(m, args)])) as unknown as JobsRepo;
}

export const httpRepo = criarHttpRepo();
