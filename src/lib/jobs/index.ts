import type { JobsRepo } from "./repo";
import { demoRepo } from "./demo-repo";

/**
 * Backend do sistema de Carreiras, escolhido por NEXT_PUBLIC_JOBS_BACKEND (lido no build):
 * - "demo": tudo no navegador (localStorage), só para apresentação. Fica no .env.local, nunca no .env de produção.
 * - "supabase": implementação definitiva (ainda não existe; entra como outro arquivo que implementa JobsRepo).
 * - ausente: o sistema fica desligado e /jobs/colaborador, /jobs/denuncia e /jobs/admin mostram "em breve".
 */
export type JobsBackend = "demo" | "supabase";

const valor = process.env.NEXT_PUBLIC_JOBS_BACKEND;
export const JOBS_BACKEND: JobsBackend | null = valor === "demo" || valor === "supabase" ? valor : null;

/** Sistema ligado: só quando existe uma implementação para o backend escolhido */
export const jobsSistemaAtivo = JOBS_BACKEND === "demo";
export const jobsModoDemo = JOBS_BACKEND === "demo";

export function getRepo(): JobsRepo {
  if (JOBS_BACKEND === "demo") return demoRepo;
  // TODO (Supabase): return supabaseRepo, de src/lib/jobs/supabase-repo.ts, implementando JobsRepo
  throw new Error("Sistema de Carreiras desligado: defina NEXT_PUBLIC_JOBS_BACKEND.");
}

export type { JobsRepo } from "./repo";
export type * from "./types";
