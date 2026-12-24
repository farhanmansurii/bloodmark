import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The engine cannot see the folder. It names the files that it misses, and refuses the ones outside the folder of the template. */
export function readFiles(engine, template, data, folder) {
  const files = {};
  for (;;) {
    const report = engine.check(template, data, files);
    let found = false;
    for (const { code, message } of report.problems) {
      const name = code === "missing_file" ? /^There is no file "(.+)"\.$/s.exec(message)?.[1] : undefined;
      if (name === undefined || name in files) continue;
      try { files[name] = `data:application/octet-stream;base64,${readFileSync(join(folder, name)).toString("base64")}`; found = true; } catch { /* It stays a problem. */ }
    }
    if (!found) return { report, files };
  }
}
