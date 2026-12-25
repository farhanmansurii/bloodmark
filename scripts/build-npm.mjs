/** Makes `npm/dist`, what the npm package `bloodmark` needs beside its own files: the engine, the code of `packages/core` and its types. */

import { execFileSync } from "node:child_process";
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
await build({ entryPoints: [at("packages/core/src/index.ts")], outfile: at("npm/dist/index.js"), bundle: true, format: "esm", target: "es2022" });
execFileSync(process.execPath, [at("node_modules/typescript/bin/tsc"), at("packages/core/src/index.ts"), "--declaration", "--emitDeclarationOnly", "--allowImportingTsExtensions", "--target", "es2023", "--module", "esnext", "--moduleResolution", "bundler", "--strict", "false", "--skipLibCheck", "--outDir", at("npm/dist/types")], { stdio: "inherit" });
for (const file of readdirSync(at("npm/dist/types"))) {
  let text = readFileSync(at(`npm/dist/types/${file}`), "utf8").replace(/(["']\.\/\w+)\.ts(["'])/g, "$1.js$2");
  // In Node the engine is found without a source.
  if (file === "index.d.ts") text = text.replace("loadEngine(source: ", "loadEngine(source?: ");
  writeFileSync(at(`npm/dist/types/${file}`), text);
}
copyFileSync(at("demo/public/engine.wasm"), at("npm/dist/engine.wasm"));
copyFileSync(at("docs/agent-guide.md"), at("npm/dist/guide.md"));
// The pages for `bloodmark tools`. `files` in package.json leaves out what is there twice.
execFileSync(process.execPath, [at("node_modules/vite/bin/vite.js"), "build", "--mode", "npm", "--outDir", at("npm/dist/site"), "--emptyOutDir", "--logLevel", "warn"], { stdio: "inherit", cwd: at("demo") });
copyFileSync(at("LICENSE"), at("npm/LICENSE"));
