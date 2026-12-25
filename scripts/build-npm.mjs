/** Makes `npm/dist`, what the npm package `bloodmark` needs beside its own files: the engine, the code of `packages/core` and of `packages/text`, and their types. */

import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
await build({ entryPoints: [at("packages/core/src/index.ts")], outfile: at("npm/dist/index.js"), bundle: true, format: "esm", target: "es2022" });
// The text box. It loads the engine, which is in the file above, only for a PDF.
const core = { name: "core", setup: (own) => { own.onResolve({ filter: /^@bloodmark\/core$/ }, () => ({ path: "./index.js", external: true })); } };
await build({ entryPoints: [at("packages/text/index.ts")], outfile: at("npm/dist/text.js"), bundle: true, minify: true, format: "esm", target: "es2022", plugins: [core] });
execFileSync(process.execPath, [at("node_modules/typescript/bin/tsc"), at("packages/core/src/index.ts"), "--declaration", "--emitDeclarationOnly", "--allowImportingTsExtensions", "--target", "es2023", "--module", "esnext", "--moduleResolution", "bundler", "--strict", "false", "--skipLibCheck", "--outDir", at("npm/dist/types")], { stdio: "inherit" });
for (const file of readdirSync(at("npm/dist/types"), { recursive: true }).filter((name) => name.endsWith(".ts"))) {
  let text = readFileSync(at(`npm/dist/types/${file}`), "utf8").replace(/(["']\.\.?\/[\w/]+)\.ts(["'])/g, "$1.js$2");
  // In Node the engine is found without a source.
  if (file === "index.d.ts") text = text.replace("loadEngine(source: ", "loadEngine(source?: ");
  writeFileSync(at(`npm/dist/types/${file}`), text);
}
mkdirSync(at("npm/dist/types/text"), { recursive: true });
execFileSync(process.execPath, [at("node_modules/typescript/bin/tsc"), at("packages/text/index.ts"), "--declaration", "--emitDeclarationOnly", "--allowImportingTsExtensions", "--target", "es2023", "--module", "esnext", "--moduleResolution", "bundler", "--strict", "false", "--skipLibCheck", "--rootDir", at("packages"), "--outDir", at("npm/dist/types/all")], { stdio: "inherit" });
for (const name of ["index", "pdf"]) {
  const text = readFileSync(at(`npm/dist/types/all/text/${name}.d.ts`), "utf8");
  writeFileSync(at(`npm/dist/types/text/${name}.d.ts`), text.replace(/(["']\.\/\w+)\.ts(["'])/g, "$1.js$2").replaceAll("@bloodmark/core", "../index.js"));
}
rmSync(at("npm/dist/types/all"), { recursive: true });
copyFileSync(at("demo/public/engine.wasm"), at("npm/dist/engine.wasm"));
copyFileSync(at("docs/agent-guide.md"), at("npm/dist/guide.md"));
// The pages for `bloodmark tools`. `files` in package.json leaves out what is there twice.
execFileSync(process.execPath, [at("node_modules/vite/bin/vite.js"), "build", "--mode", "npm", "--outDir", at("npm/dist/site"), "--emptyOutDir", "--logLevel", "warn"], { stdio: "inherit", cwd: at("demo") });
copyFileSync(at("LICENSE"), at("npm/LICENSE"));
