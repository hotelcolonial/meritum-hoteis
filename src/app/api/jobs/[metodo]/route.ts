import { tratarPedido } from "@/lib/jobs/server/rota";

/**
 * API do sistema de Carreiras no modo Supabase: o navegador só fala com esta rota; ela fala com o Supabase no
 * servidor (chave secreta) e confere a sessão e as permissões em cada chamada. No modo demo, não é usada.
 */
export async function POST(req: Request, ctx: { params: Promise<{ metodo: string }> }) {
  if (process.env.NEXT_PUBLIC_JOBS_BACKEND !== "supabase") return Response.json({ erro: "Não encontrado." }, { status: 404 });
  const { metodo } = await ctx.params;
  return tratarPedido(req, metodo);
}
