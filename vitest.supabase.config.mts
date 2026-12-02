import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * npm run test:supabase: roda o sistema inteiro (repositório HTTP → rota /api/jobs → Supabase real), com
 * SUPABASE_URL, SUPABASE_SECRET_KEY e SUPABASE_DB_URL do .env.local. Cria dados de teste e apaga tudo no fim.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "server-only": path.resolve(import.meta.dirname, "src/lib/jobs/server/__teste__/server-only.ts"),
    },
  },
  test: {
    include: ["**/*.integracao.test.ts"],
    testTimeout: 120_000,
    hookTimeout: 180_000,
    fileParallelism: false,
  },
});
