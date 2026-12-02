import "server-only";
import { enderecoDoPedido, lerCookies, origemValida } from "./seguranca";
import { criarServidorRepo, METODOS_PERMITIDOS } from "./servidor-repo";

/**
 * POST /api/jobs/[metodo]: corpo = lista de argumentos (JSON). Resposta: { r } com o resultado, ou { erro }.
 * Só aceita pedidos do próprio site (Origin + Sec-Fetch-Site) com corpo JSON. Nunca registra o conteúdo do pedido
 * nos logs (denúncias, respostas e senhas passam por aqui).
 */
const json = (corpo: unknown, status = 200, cookies: string[] = []) => {
  const h = new Headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" });
  for (const c of cookies) h.append("Set-Cookie", c);
  return new Response(JSON.stringify(corpo), { status, headers: h });
};

export async function tratarPedido(req: Request, metodo: string): Promise<Response> {
  if (!origemValida(req)) return json({ erro: "Origem não permitida." }, 403);
  if (!(req.headers.get("content-type") ?? "").startsWith("application/json")) return json({ erro: "Formato inválido." }, 415);
  if (!METODOS_PERMITIDOS.has(metodo)) return json({ erro: "Não encontrado." }, 404);

  let args: unknown;
  try {
    const texto = await req.text();
    if (texto.length > 2_000_000) return json({ erro: "Pedido grande demais." }, 413);
    args = JSON.parse(texto);
  } catch {
    return json({ erro: "Formato inválido." }, 400);
  }
  if (!Array.isArray(args) || args.length > 4) return json({ erro: "Formato inválido." }, 400);

  const ctx = { cookies: lerCookies(req.headers.get("cookie")), saida: [] as string[], endereco: enderecoDoPedido(req) };
  const repo = criarServidorRepo(ctx) as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
  try {
    const r = await repo[metodo](...args);
    return json({ r: r ?? null }, 200, ctx.saida);
  } catch (e) {
    // Erros de validação (criarDenuncia) voltam com a mensagem; erros do banco, sem detalhes
    const validacao = e instanceof Error && e.constructor === Error;
    if (!validacao) console.error(`[jobs] ${metodo}: falha no servidor`, (e as { codigo?: string })?.codigo ?? "");
    return json({ erro: validacao ? (e as Error).message : "Não foi possível concluir agora. Tente de novo." }, validacao ? 422 : 500, ctx.saida);
  }
}
