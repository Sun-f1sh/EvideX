import { createRequire } from "node:module";

/**
 * Test-only shim. Vite's built-in module list predates `node:sqlite`, so a
 * static import is rewritten to the bare id "sqlite". Loading it through
 * Node's own require keeps the built-in intact under Vitest.
 */
const require = createRequire(import.meta.url);
const sqlite = require("node:sqlite") as typeof import("node:sqlite");

export const DatabaseSync = sqlite.DatabaseSync;
export default sqlite;
