import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

// Vercel runs api/*.ts as plain Node ESM, which needs an explicit ".js" on every relative import.
// A bare "../src/server/mx" builds fine but crashes the function with ERR_MODULE_NOT_FOUND.
// Covers `import x from "./a"`, `export { x } from "./a"` and side-effect `import "./a"`; type-only imports are erased.
const VALUE_IMPORT = /^\s*(?:import|export)\s+(?!type\b)(?:[^;]*?from\s+)?["'](\.{1,2}\/[^"']+)["']/gm;

function badImports(file: string, seen = new Set<string>()): string[] {
  if (seen.has(file)) return [];
  seen.add(file);
  const out: string[] = [];
  for (const m of readFileSync(file, "utf8").matchAll(VALUE_IMPORT)) {
    const spec = m[1]!;
    if (!spec.endsWith(".js")) out.push(`${file}: ${spec}`);
    else out.push(...badImports(resolve(dirname(file), spec.replace(/\.js$/, ".ts")), seen));
  }
  return out;
}

describe("serverless function imports", () => {
  it.each(["mx.ts", "send.ts"])("api/%s and everything it loads use .js relative imports", (entry) => {
    expect(badImports(resolve(__dirname, entry))).toEqual([]);
  });
});
