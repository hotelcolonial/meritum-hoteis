import path from "node:path";
import { defineConfig } from "vitest/config";

/** npm test: testes sem rede (o banco é simulado em memória). O teste contra o Supabase real: npm run test:supabase */
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "server-only": path.resolve(import.meta.dirname, "src/lib/jobs/server/__teste__/server-only.ts"),
    },
  },
  test: {
    exclude: ["**/node_modules/**", "**/*.integracao.test.ts"],
  },
});
