import { NextResponse, type NextRequest } from "next/server";
import { ROUTES, slugDaVaga } from "@/lib/site";

const KNOWN = new Set<string>(Object.values(ROUTES));

/** Carreiras (/jobs e /jobs/*, em qualquer idioma): por enquanto fora dos buscadores */
const isJobs = (path: string) => path === "/jobs" || path.startsWith("/jobs/");

/**
 * Idiomas por URL. O português continua na raiz (/, /gestao...) e é servido, por dentro, pelas páginas de /pt.
 * /es e /en passam direto. /pt/... digitado à mão volta para a raiz, para não existirem duas URLs da mesma página.
 * Rota desconhecida: mostra a página 404 do site no idioma, com status 404 (renderizada no servidor).
 */
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname === "/pt" || pathname.startsWith("/pt/")) {
    const url = req.nextUrl.clone();
    url.pathname = pathname.slice(3) || "/";
    return NextResponse.redirect(url, 308);
  }
  const m = pathname.match(/^\/(es|en)(\/.*)?$/);
  const locale = m ? m[1] : "pt";
  const rest = m ? m[2] || "/" : pathname;
  const url = req.nextUrl.clone();
  let res: NextResponse;
  // Rotas fixas do site e as páginas de vaga (/jobs/vagas/[slug])
  if (!KNOWN.has(rest.length > 1 ? rest.replace(/\/$/, "") : rest) && !slugDaVaga(rest)) {
    url.pathname = `/${locale}/404`;
    res = NextResponse.rewrite(url, { status: 404 });
  } else if (m) {
    res = NextResponse.next();
  } else {
    url.pathname = "/pt" + (pathname === "/" ? "" : pathname);
    res = NextResponse.rewrite(url);
  }
  // Reforço do <meta name="robots" content="noindex, nofollow"> das páginas de Carreiras
  if (isJobs(rest)) res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

// Arquivos (com ponto no nome), API, assets e internos do Next não passam pelo proxy
export const config = {
  matcher: ["/((?!api/|_next/|assets/|og/|.*\\.).*)"],
};
