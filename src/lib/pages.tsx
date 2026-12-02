import type { ReactNode } from "react";
import HomeHero from "@/components/HomeHero";
import SiteHeader from "@/components/SiteHeader";
import JsonLd from "@/components/JsonLd";
import JobsPage, { JobsSoon, JobsSystemPage, JobsVagaPage, JobsVagasPage } from "@/components/Jobs";
import AvisoPrivacidade from "@/components/AvisoPrivacidade";
import Acompanhar from "@/components/jobs-system/Acompanhar";
import AdminLogin from "@/components/jobs-system/AdminLogin";
import AdminPainel from "@/components/jobs-system/AdminPainel";
import ColaboradorLogin from "@/components/jobs-system/ColaboradorLogin";
import ColaboradorPainel from "@/components/jobs-system/ColaboradorPainel";
import DenunciaForm from "@/components/jobs-system/DenunciaForm";
import { jobsSistemaAtivo } from "@/lib/jobs";
import { CONTENT, type SiteContent } from "@/content";
import type { Locale } from "@/i18n/config";
import { getDict, type Dict } from "@/i18n/dictionaries";
import { slugDaVaga } from "./site";
import { breadcrumbLd, ENTITY_ID, faqLd, PAGES, propertyLd, webPageLd, type SeoKey } from "./seo";

type Def = {
  seo: SeoKey;
  /** nome da página na trilha (breadcrumb); sem trilha na home */
  crumb?: (d: Dict) => string;
  property?: "colonial" | "pousada" | "villa" | "autopark";
  faq?: boolean;
  /** Parte variável da rota (slug da vaga em /jobs/vagas/[slug]) */
  param?: string;
};

/** Páginas de Carreiras: textos nos dicionários (d.jobs), componentes em components/Jobs.tsx */
const JOBS_KEYS = ["jobs", "jobsColaborador", "jobsDenuncia", "jobsAcompanhar", "jobsPrivacidade", "jobsPainel", "jobsAdmin", "jobsAdminPainel", "jobsVagas", "jobsVaga"] as const;
type JobsKey = (typeof JOBS_KEYS)[number];
const isJobs = (k: SeoKey): k is JobsKey => (JOBS_KEYS as readonly SeoKey[]).includes(k);

/** Cada rota do site (igual nos três idiomas) e o que ela mostra. */
const DEFS: Record<string, Def> = {
  "": { seo: "home" },
  "a-meritum": { seo: "meritum", crumb: (d) => d.crumbs.meritum },
  gestao: { seo: "gestao", crumb: (d) => d.crumbs.gestao },
  contato: { seo: "contato", crumb: (d) => d.crumbs.contato },
  "hotel-colonial-iguacu": { seo: "colonial", crumb: () => "Hotel Colonial Iguaçu", property: "colonial" },
  "pousada-cataratas": { seo: "pousada", crumb: () => "Pousada Cataratas", property: "pousada" },
  "villa-colonial": { seo: "villa", crumb: () => "Villa Colonial", property: "villa" },
  "colonial-autopark": { seo: "autopark", crumb: () => "Colonial Autopark", property: "autopark" },
  "bora-de-novo": { seo: "bora", crumb: () => "Bora de Novo", faq: true },
  "minha-reserva": { seo: "reserva", crumb: (d) => d.crumbs.reserva },
  "area-do-hospede": { seo: "hospede", crumb: (d) => d.crumbs.hospede },
  jobs: { seo: "jobs", crumb: (d) => d.crumbs.jobs },
  // Páginas do sistema: sempre noindex e fora do sitemap (HIDDEN_PAGES em seo.ts)
  "jobs/colaborador": { seo: "jobsColaborador" },
  "jobs/denuncia": { seo: "jobsDenuncia" },
  "jobs/denuncia/acompanhar": { seo: "jobsAcompanhar" },
  // Aviso de Privacidade: só em português nas três rotas de idioma, no ar mesmo com o sistema desligado
  "jobs/privacidade": { seo: "jobsPrivacidade" },
  // Sistema de Carreiras: ligado só com NEXT_PUBLIC_JOBS_BACKEND (modo demo agora); desligado, mostra "em breve"
  "jobs/colaborador/painel": { seo: "jobsPainel" },
  "jobs/admin": { seo: "jobsAdmin" },
  "jobs/admin/painel": { seo: "jobsAdminPainel" },
  // Vagas no visual da landing; /jobs/vagas/[slug] é resolvida em findPage
  "jobs/vagas": { seo: "jobsVagas" },
};

export const SLUGS = Object.keys(DEFS);
/** A chave é o caminho sem a barra inicial: [] → "", ["jobs", "denuncia"] → "jobs/denuncia" */
export const findPage = (slug: string[] | undefined): Def | undefined => {
  const key = (slug ?? []).join("/");
  if (Object.hasOwn(DEFS, key)) return DEFS[key];
  const vaga = slugDaVaga("/" + key);
  return vaga ? { seo: "jobsVaga", param: vaga } : undefined;
};

export function renderPage(def: Def, locale: Locale): ReactNode {
  const d = getDict(locale);
  const c: SiteContent = CONTENT[locale];
  const { path } = PAGES[def.seo];
  const ld: object[] = [webPageLd(def.seo, locale, def.property ? ENTITY_ID[def.property] : undefined)];
  if (def.crumb) ld.push(breadcrumbLd([{ name: def.crumb(d), path }], locale, d.crumbs.home));
  if (def.property) ld.push(propertyLd(def.property, locale));
  if (def.faq) ld.push(faqLd(c.faq, locale));

  if (def.seo === "home") {
    const Home = c.home;
    return (
      <>
        <JsonLd data={ld} />
        <HomeHero />
        <span id="mn-conteudo" tabIndex={-1} />
        <Home />
      </>
    );
  }
  if (isJobs(def.seo)) {
    return (
      <>
        <JsonLd data={ld} />
        {renderJobs(def.seo, locale, def.param)}
      </>
    );
  }
  const { Hero, Content } = c[def.seo as Exclude<SeoKey, "home" | JobsKey>];
  return (
    <>
      <JsonLd data={ld} />
      <Hero>
        <SiteHeader page={def.seo} />
      </Hero>
      <span id="mn-conteudo" tabIndex={-1} />
      <Content />
    </>
  );
}

/** Landing, páginas do sistema (com ele ligado) ou "em breve" */
function renderJobs(key: JobsKey, locale: Locale, param?: string): ReactNode {
  if (key === "jobs") return <JobsPage locale={locale} />;
  // Vagas: páginas públicas (sem o sistema ligado, mostram "nenhuma vaga")
  if (key === "jobsVagas") return <JobsVagasPage />;
  if (key === "jobsVaga") return <JobsVagaPage slug={param ?? ""} />;
  if (key === "jobsPrivacidade") return <AvisoPrivacidade />;
  if (!jobsSistemaAtivo) {
    const kind = key === "jobsDenuncia" || key === "jobsAcompanhar" ? "report" : key === "jobsColaborador" || key === "jobsPainel" ? "employee" : "admin";
    return <JobsSoon locale={locale} kind={kind} />;
  }
  const tela = {
    jobsDenuncia: <DenunciaForm />,
    jobsAcompanhar: <Acompanhar />,
    jobsColaborador: <ColaboradorLogin />,
    jobsPainel: <ColaboradorPainel />,
    jobsAdmin: <AdminLogin />,
    jobsAdminPainel: <AdminPainel />,
  }[key];
  return <JobsSystemPage>{tela}</JobsSystemPage>;
}
