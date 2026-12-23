/** UI strings for the editor. Hosts can add locales or override keys. */

export type Locale = "en" | "hi";

const en: Record<string, string> = {
  editor: "Page editor",
  invoice: "Invoice",
  proposal: "Proposal",
  blank: "Blank",
  stress: "200 shapes",
  undo: "Undo",
  redo: "Redo",
  duplicate: "Duplicate",
  delete: "Delete",
  group: "Group",
  ungroup: "Ungroup",
  front: "Front",
  back: "Back",
  addPage: "Add page",
  removePage: "Remove page",
  prev: "Previous page",
  next: "Next page",
  exportPdf: "Export PDF",
  exportJson: "Export JSON",
  importJson: "Import JSON",
  rect: "Rectangle",
  ellipse: "Ellipse",
  line: "Line",
  star: "Star",
  path: "Path",
  text: "Text",
  bold: "Bold",
  italic: "Italic",
  underline: "Underline",
  image: "Image",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  properties: "Properties",
  layers: "Layers",
  data: "Data",
  selectHint: "Select an element on the page.",
  tools: "Tools",
  inspect: "Inspect",
  playground: "Playground",
  docs: "Docs",
  loading: "Loading engine",
  ready: "Ready",
};

const hi: Record<string, string> = {
  ...en,
  editor: "पृष्ठ संपादक",
  undo: "पूर्ववत",
  redo: "फिर करें",
  delete: "हटाएँ",
  properties: "गुण",
  layers: "परतें",
  tools: "उपकरण",
  inspect: "जाँच",
  loading: "इंजन लोड हो रहा है",
  ready: "तैयार",
};

const tables: Record<string, Record<string, string>> = { en, hi };

export function t(key: string, locale: string = "en"): string {
  return tables[locale]?.[key] ?? tables.en[key] ?? key;
}

export function registerLocale(locale: string, strings: Record<string, string>) {
  tables[locale] = { ...(tables[locale] ?? tables.en), ...strings };
}
