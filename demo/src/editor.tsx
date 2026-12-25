/** The editor page of the site. It opens what the playground hands over, the last document in this browser, or an example. */

import { useState } from "react";
import { createRoot } from "react-dom/client";
import { loadEngine, type Files } from "@bloodmark/core";
import { newId, type Doc, type Json } from "@bloodmark/editor";
import { EditorApp, lastWork, type Design } from "@bloodmark/react";
import { Icon, Menu, type IconName } from "@bloodmark/react/ui";
import "@bloodmark/react/ui/ui.css";
import "@bloodmark/react/editor.css";
import "./editor.css";
import { takeOver } from "./handoff";
import { EXAMPLES } from "./playground/examples";
import { pdfTools } from "./tools/plugin";

const LAST = "bloodmark:document";
const FILES = "bloodmark-document-files";

const PLUGINS = [pdfTools];

type Work = { id?: string; name: string; document?: Doc; notice?: string };

async function filesIn(cacheName: string): Promise<Files> {
  try {
    const cache = await caches.open(cacheName);
    const names = await cache.keys();
    return Object.fromEntries(await Promise.all(names.map(async (request) => [
      decodeURIComponent(new URL(request.url).pathname.split("/").pop()!), await (await cache.match(request))!.text(),
    ])));
  } catch {
    // No storage in a private window.
    return {};
  }
}
const withFiles = (document: Doc, files: Files): Doc => ({ ...document, assets: { ...(document.assets as object), ...Object.fromEntries(Object.entries(files).map(([name, data]) => [name, { data }])) } as Json });

/** What the playground or the PDF tools send when someone wants to go on by hand. */
async function handedOver(): Promise<Work | null> {
  try {
    const text = await takeOver("bloodmark:handoff");
    const { name, document, files, notice = "This is a copy. Changes here do not go back to the template." } = JSON.parse(text!) as { name: string; document: Doc | string; files?: Files; notice?: string };
    const plain = typeof document === "string" ? (JSON.parse(document) as Doc) : document;
    // Large photos do not fit in the message. The playground also keeps them in this cache.
    const images = files ?? await filesIn("bloodmark-files");
    return { name, document: withFiles(plain, images), notice };
  } catch {
    return null;
  }
}
/** Where this page kept its document before the editor did that itself. */
async function lastTime(): Promise<Work | null> {
  try {
    const { name, document } = JSON.parse(localStorage.getItem(LAST)!) as { name: string; document: Doc };
    return { name, document: withFiles(document, await filesIn(FILES)) };
  } catch {
    return null;
  }
}
const load = async (file: string) => {
  const answer = await fetch(`examples/${file}`);
  if (!answer.ok) throw new Error(`${file} did not load.`);
  return answer;
};
async function uri(file: string) {
  const reader = new FileReader();
  reader.readAsDataURL(await (await load(file)).blob());
  await new Promise((done) => { reader.onload = done; });
  return [file, reader.result as string];
}
let engine: ReturnType<typeof loadEngine> | null = null;
/** The examples of the playground, filled with their data. */
const DESIGNS: Design[] = EXAMPLES.map(({ id, name, size, files }) => ({
  id, name, size,
  async load() {
    const [filler, template, data, ...own] = await Promise.all([
      (engine ??= loadEngine(import.meta.env.VITE_ENGINE)), load(`${id}.template.json`).then((answer) => answer.text()), load(`${id}.data.json`).then((answer) => answer.text()), ...files.map(uri),
    ]);
    const inside = Object.fromEntries(own) as Files;
    const filled = filler.fill(template, data, inside);
    if (!filled.ok) throw new Error(filled.problems[0]?.message);
    return withFiles(filled.document as Doc, inside);
  },
}));
/** A first visit starts with a finished page, not with an empty one. */
const example = async (): Promise<Work> => ({ name: DESIGNS[0].name, document: await DESIGNS[0].load() });

const root = document.documentElement;
const THEMES: { theme: string; label: string; icon: IconName }[] = [
  { theme: "light", label: "Light", icon: "sun" }, { theme: "dark", label: "Dark", icon: "moon" }, { theme: "system", label: "System", icon: "screen" },
];
/** The colour of the browser around the page: the light one, then the dark one. */
const bars = [...document.querySelectorAll<HTMLMetaElement>("meta[name=theme-color]")];
const colours = bars.map((bar) => bar.content);

/** The same choice as in the playground, under the same key. */
function setTheme(theme: string) {
  // Without this, every button fades to its new colour at its own speed.
  const still = Object.assign(document.createElement("style"), { textContent: "* { transition: none !important }" });
  document.head.append(still);
  if (theme === "system") {
    delete root.dataset.theme;
    localStorage.removeItem("bloodmark:theme");
  } else {
    root.dataset.theme = theme;
    localStorage.setItem("bloodmark:theme", theme);
  }
  bars.forEach((bar, i) => { bar.content = theme === "system" ? colours[i] : colours[theme === "dark" ? 1 : 0]; });
  void root.offsetWidth;
  still.remove();
}
if (root.dataset.theme) setTheme(root.dataset.theme);

function ThemeMenu() {
  const [theme, set] = useState(root.dataset.theme ?? "system");
  const now = THEMES.find((one) => one.theme === theme)!;
  return (
    <Menu label={`Colours: ${now.label}`} square items={THEMES.map((one) => ({ ...one, checked: one === now, onSelect: () => { setTheme(one.theme); set(one.theme); } }))}><Icon name={now.icon} /></Menu>
  );
}

function EditorPage(first: Work) {
  const [name, setName] = useState(first.name);
  const [document, setDocument] = useState(first.document);
  const [keep] = useState(() => first.id ?? newId("work"));
  return (
    <EditorApp
      autoFocus wasmUrl={import.meta.env.VITE_ENGINE}
      document={document} onChange={setDocument} name={name} onRename={setName} keep={keep}
      notice={first.notice}
      brand={<h1><a href="./playground.html" data-tip="Go to the playground">Bloodmark</a></h1>}
      actions={<ThemeMenu />}
      designs={DESIGNS}
      plugins={PLUGINS}
    />
  );
}

const first: Work = (await handedOver()) ?? (await lastWork()) ?? (await lastTime()) ?? (await example().catch(() => ({ name: "Untitled" })));
createRoot(document.getElementById("root")!).render(<EditorPage {...first} />);
