import { existsSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Load `.env` into process.env, if one exists.
 *
 * Uses Node's built-in loader (20.12+) rather than the `dotenv` package —
 * there's no need for a dependency to read a key=value file. Real environment
 * variables always win: `loadEnvFile` does not overwrite anything already set,
 * so `OPENAI_API_KEY=… npm start` still beats the file.
 *
 * Import this module *first* in the entry point.
 */
export function loadEnv(): { loaded: boolean; path: string | null } {
  // Walk upward from the working directory. In this monorepo `.env` lives at
  // the repo root but the server is commonly started from `server/`, so
  // checking only cwd silently finds nothing.
  let current = resolve(process.cwd());

  for (let depth = 0; depth < 5; depth++) {
    const candidate = resolve(current, ".env");
    if (existsSync(candidate)) {
      try {
        process.loadEnvFile(candidate);
        return { loaded: true, path: candidate };
      } catch (err) {
        console.warn(`[env] could not read ${candidate}:`, err instanceof Error ? err.message : err);
        return { loaded: false, path: candidate };
      }
    }

    const parent = resolve(current, "..");
    if (parent === current) break; // filesystem root
    current = parent;
  }

  return { loaded: false, path: null };
}

const result = loadEnv();
if (result.loaded) {
  console.log(`[env] loaded ${result.path}`);
}
