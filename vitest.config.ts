import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "node:sqlite": fileURLToPath(new URL("./tests/node-sqlite-shim.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    reporters: ["default"],
    testTimeout: 10_000,
    // Integration files share the local PostgreSQL test database.
    fileParallelism: false,
  },
});
