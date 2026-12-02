import type { JobsRepo } from "./repo";
import { demoRepo } from "./demo-repo";
import { httpRepo } from "./http-repo";

/**
 * Backend do sistema de Carreiras, escolhido por NEXT_PUBLIC_JOBS_BACKEND (lido no build):
 * - "demo": tudo no navegador (localStorage), só para apresentação. Faixa de demonstração, acessos de teste e
 *   "Restaurar demonstração" só aparecem aqui.
 * - "supabase": o navegador chama /api/jobs/... (http-repo.ts); o servidor fala com o Supabase (server/). Regras em
 *   SUPABASE.md.
 * - ausente: o sistema fica desligado e /jobs/colaborador, /jobs/denuncia e /jobs/admin mostram "em breve".
 */
export type JobsBackend = "demo" | "supabase";

const valor = process.env.NEXT_PUBLIC_JOBS_BACKEND;
export const JOBS_BACKEND: JobsBackend | null = valor === "demo" || valor === "supabase" ? valor : null;

/** Sistema ligado: só quando existe uma implementação para o backend escolhido */
export const jobsSistemaAtivo = JOBS_BACKEND !== null;
export const jobsModoDemo = JOBS_BACKEND === "demo";

export function getRepo(): JobsRepo {
  if (JOBS_BACKEND === "demo") return demoRepo;
  if (JOBS_BACKEND === "supabase") return httpRepo;
  throw new Error("Sistema de Carreiras desligado: defina NEXT_PUBLIC_JOBS_BACKEND.");
}

export type { JobsRepo } from "./repo";
export * from "./types";
