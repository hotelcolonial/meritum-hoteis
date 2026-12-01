import type { Metadata } from "next";
import { notFound } from "next/navigation";
import NotFoundView from "@/components/NotFoundView";
import { isLocale } from "@/i18n/config";
import { getDict } from "@/i18n/dictionaries";
import { findPage, renderPage, SLUGS } from "@/lib/pages";
import { pageMetadata } from "@/lib/seo";
import { localePath } from "@/i18n/config";
import { NOINDEX, rotaVaga } from "@/lib/site";

type Props = { params: Promise<{ locale: string; slug?: string[] }> };

/** Página 404 do site. O proxy reescreve qualquer rota desconhecida para /{idioma}/404, já com status 404. */
const NOT_FOUND_SLUG = "404";
const isNotFound = (slug?: string[]) => slug?.length === 1 && slug[0] === NOT_FOUND_SLUG;

// Todas as páginas (inclusive as de dois níveis, como jobs/colaborador) e a 404 são geradas no build para cada idioma
export function generateStaticParams() {
  return [...SLUGS, NOT_FOUND_SLUG].map((s) => ({ slug: s ? s.split("/") : [] }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const def = findPage(slug);
  if (!def || !isLocale(locale)) {
    return { title: { absolute: getDict(isLocale(locale) ? locale : "pt").notFound.title }, robots: NOINDEX ? { index: false, follow: false } : { index: false } };
  }
  const meta = pageMetadata(def.seo, locale);
  // Página de vaga: a URL canônica é a da própria vaga
  if (def.seo === "jobsVaga" && def.param) return { ...meta, alternates: { canonical: localePath(locale, rotaVaga(def.param)) } };
  return meta;
}

export default async function Page({ params }: Props) {
  const { locale, slug } = await params;
  if (isNotFound(slug)) return <NotFoundView />;
  const def = findPage(slug);
  if (!def || !isLocale(locale)) notFound();
  return renderPage(def, locale);
}
