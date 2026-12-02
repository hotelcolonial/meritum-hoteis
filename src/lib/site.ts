export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.meritumhoteis.com.br").replace(/\/$/, "");

/** Ambientes de teste: NEXT_PUBLIC_NOINDEX=true bloqueia a indexação (robots.txt e meta robots). Lido no build. */
export const NOINDEX = process.env.NEXT_PUBLIC_NOINDEX === "true";

export type PageKey =
  | "home" | "meritum" | "gestao" | "contato" | "colonial" | "pousada" | "villa" | "autopark"
  | "bora" | "reserva" | "hospede" | "jobs" | "404";

export const ROUTES = {
  home: "/",
  meritum: "/a-meritum",
  gestao: "/gestao",
  contato: "/contato",
  colonial: "/hotel-colonial-iguacu",
  pousada: "/pousada-cataratas",
  villa: "/villa-colonial",
  autopark: "/colonial-autopark",
  bora: "/bora-de-novo",
  reserva: "/minha-reserva",
  hospede: "/area-do-hospede",
  jobs: "/jobs",
  jobsColaborador: "/jobs/colaborador",
  jobsDenuncia: "/jobs/denuncia",
  jobsAcompanhar: "/jobs/denuncia/acompanhar",
  jobsPainel: "/jobs/colaborador/painel",
  jobsAdmin: "/jobs/admin",
  jobsAdminPainel: "/jobs/admin/painel",
  jobsVagas: "/jobs/vagas",
  /** Aviso de Privacidade dos Colaboradores (só em português, noindex) */
  jobsPrivacidade: "/jobs/privacidade",
} as const;

/** Página de uma vaga: /jobs/vagas/[slug] (slug só com letras minúsculas, números e hífens) */
export const SLUG_VAGA = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const rotaVaga = (slug: string) => `${ROUTES.jobsVagas}/${slug}`;
/** "/jobs/vagas/recepcionista-hotel" → "recepcionista-hotel"; outros caminhos → null */
export function slugDaVaga(path: string): string | null {
  const m = path.replace(/\/$/, "").match(/^\/jobs\/vagas\/([^/]+)$/);
  return m && m[1].length <= 90 && SLUG_VAGA.test(m[1]) ? m[1] : null;
}

/** Páginas de Carreiras: /jobs e qualquer /jobs/* (caminho já sem o prefixo de idioma, ver splitLocale) */
export const isJobsPath = (path: string) => path === ROUTES.jobs || path.startsWith(ROUTES.jobs + "/");

/**
 * Páginas do sistema de Carreiras (denúncia, colaborador, painel interno e Aviso de Privacidade), com ou sem subpáginas, em qualquer idioma
 * (caminho já sem o prefixo de idioma). Nelas NENHUM script de terceiros é carregado (ThirdPartyScripts.tsx).
 */
export const isSistemaPath = (path: string) =>
  [ROUTES.jobsDenuncia, ROUTES.jobsColaborador, ROUTES.jobsAdmin, ROUTES.jobsPrivacidade].some((r) => path === r || path.startsWith(r + "/"));

export const HOTELS = [
  { key: "colonial", name: "Hotel Colonial Iguaçu", href: ROUTES.colonial },
  { key: "pousada", name: "Pousada Cataratas", href: ROUTES.pousada },
  { key: "villa", name: "Villa Colonial", href: ROUTES.villa },
  { key: "autopark", name: "Colonial Autopark", href: ROUTES.autopark },
] as const;

/** Dados institucionais da Méritum (usados no rodapé e nos dados estruturados). */
export const ORG = {
  name: "Méritum Hotéis",
  legalName: "Meritum Serviços Hoteleiros Integrados Ltda.",
  cnpj: "63.854.324/0001-07",
  street: "Rodovia BR-469, 11237, Cataratas",
  city: "Foz do Iguaçu",
  region: "PR",
  postalCode: "85853-881",
  country: "BR",
  // A CONFIRMAR: e-mail institucional
  email: "contato@meritumhoteis.com.br",
  // A CONFIRMAR: preencher com os perfis oficiais; vazio esconde nada, apenas não entra no schema
  social: { instagram: "", facebook: "", linkedin: "" },
};
