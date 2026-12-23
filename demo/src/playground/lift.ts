/** Moves long `data:` URIs out of a JSON text and into Files, so people can read the JSON. And back, for a file that leaves the page. */

import { formatJson, type Files } from "@bloodmark/core";

const LONG = /^data:([\w.+-]+)\/([\w.+-]+)[;,]/;
const ENDINGS: Record<string, string> = { jpeg: "jpg", "svg+xml": "svg", "x-font-ttf": "ttf", "x-font-otf": "otf", "font-sfnt": "ttf", "octet-stream": "ttf" };
const isLong = (value: unknown): value is string => typeof value === "string" && value.length > 200 && LONG.test(value);

/** `taken` are the files that exist already. A text without long URIs, or one that is not complete JSON, comes back as it is. */
export function liftFiles(text: string, taken: Files = {}): { text: string; files: Files } {
  const files: Files = {};
  let root: any;
  try {
    root = text.includes('"data:') ? JSON.parse(text) : null;
  } catch {
    // The text stays as it is until it is complete.
  }
  if (!root) return { text, files };
  const template = Array.isArray(root.pages);
  let moved = false;

  function put(uri: string, wish: string): string {
    moved = true;
    const known = Object.entries({ ...taken, ...files }).find(([, other]) => other === uri);
    if (known) return known[0];
    const [, type, sub] = LONG.exec(uri)!;
    const stem = (wish || (type === "image" ? "image" : "font")).replace(/\.\w+$/, "").replace(/[\s/]+/g, "-");
    let name = "";
    for (let n = 1; !name || name in taken || name in files; n += 1) name = `${stem}${n > 1 ? `-${n}` : ""}.${ENDINGS[sub] ?? sub}`;
    files[name] = uri;
    return name;
  }
  function walk(value: any, wish: string): unknown {
    if (isLong(value)) return put(value, wish);
    if (Array.isArray(value)) return value.map((item) => walk(item, wish));
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value).map(([key, child]) => {
      const named = /^(src|data|url)$/.test(key) ? (typeof value.name === "string" ? value.name : wish) : template ? "" : key;
      // In a template, `data` holds the bytes and `src` holds a name.
      return [template && key === "data" && isLong(child) ? "src" : key, walk(child, named)];
    }));
  }

  if (template) {
    // The engine finds a file by the name of its asset, so the file keeps that name.
    for (const [name, asset] of Object.entries<any>(root.assets ?? {})) {
      if (!isLong(asset?.data)) continue;
      files[name] = asset.data;
      moved = true;
      delete root.assets[name];
    }
    if (moved && !Object.keys(root.assets).length) delete root.assets;
  }
  const next = walk(root, "");
  return moved ? { text: formatJson(next), files } : { text, files };
}

/** Puts the files into the `assets` of a template, so it prints anywhere. Throws when the template is not complete JSON. */
export function packFiles(template: string, files: Files): string {
  const added = Object.entries(files).map(([name, data]) => [name, { data }] as const);
  if (!added.length) return template;
  const root = JSON.parse(template);
  return formatJson({ ...root, assets: { ...root.assets, ...Object.fromEntries(added) } });
}
