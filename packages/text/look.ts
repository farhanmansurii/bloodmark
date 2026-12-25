/** How the text box looks. A page changes it through the variables at the top, such as `bloodmark-text { --bm-accent: green }`. */

const CSS_TEXT = `
bloodmark-text {
  --_ink: var(--bm-ink, light-dark(#23272f, #eceef1));
  --_soft: var(--bm-soft, light-dark(#667080, #a3abb8));
  --_paper: var(--bm-paper, light-dark(#fff, #1d2026));
  --_line: var(--bm-line, light-dark(#c9ced6, #454b56));
  --_accent: var(--bm-accent, light-dark(#1769aa, #83c5ee));
  --_radius: var(--bm-radius, 8px);
  color-scheme: light dark; display: block; color: var(--_ink); font: var(--bm-font, 16px/1.5 system-ui, sans-serif); text-align: start;
}
bloodmark-text[hidden] { display: none; }
bloodmark-text:focus { outline: none; }
.bmt-label { display: block; margin-block-end: 4px; font-size: 0.875em; font-weight: 600; }
.bmt-box { border: 1px solid var(--_line); border-radius: var(--_radius); background: var(--_paper); }
.bmt-box:has(> .bmt-field:focus) { border-color: var(--_accent); outline: 1px solid var(--_accent); }
.bmt-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; padding: 4px; border-block-end: 1px solid var(--_line); }
.bmt-bar :is(button, select, input) { box-sizing: border-box; height: 32px; margin: 0; padding: 0 6px; border: 0; border-radius: calc(var(--_radius) * 0.6); background: none; color: inherit; font: 14px/1 system-ui, sans-serif; letter-spacing: normal; text-transform: none; box-shadow: none; cursor: pointer; }
.bmt-bar button { display: inline-flex; align-items: center; justify-content: center; min-width: 32px; }
.bmt-bar select option { background: var(--_paper); color: var(--_ink); }
.bmt-bar :is(button, select):hover { background: color-mix(in srgb, var(--_ink) 8%, transparent); }
.bmt-bar button[aria-pressed="true"] { background: color-mix(in srgb, var(--_accent) 18%, transparent); color: var(--_accent); }
.bmt-bar :is(button, select, input):focus-visible { outline: 2px solid var(--_accent); outline-offset: -1px; }
.bmt-bar :disabled { opacity: 0.45; cursor: default; }
.bmt-bar input { flex: 1; min-width: 8em; cursor: text; box-shadow: inset 0 0 0 1px var(--_line); }
.bmt-bar input[aria-invalid="true"] { box-shadow: inset 0 0 0 2px light-dark(#b3261e, #ff8a80); }
.bmt-bar svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.bmt-field { position: relative; min-height: var(--bm-height, 6em); padding: 10px 12px; outline: none; white-space: pre-wrap; overflow-wrap: anywhere; caret-color: var(--_accent); cursor: text; }
.bmt-field [data-bold] { font-weight: 700; }
.bmt-field [data-italic] { font-style: italic; }
.bmt-field [data-link] { color: var(--_accent); text-decoration: underline; }
.bmt-field [data-heading] { font-weight: 700; line-height: 1.3; }
.bmt-field [data-heading="1"] { font-size: 1.5em; }
.bmt-field [data-heading="2"] { font-size: 1.25em; }
.bmt-field [data-heading="3"] { font-size: 1.1em; }
.bmt-field [role="list"] { counter-reset: bmt; }
.bmt-field [data-list] { position: relative; padding-inline-start: 1.6em; }
.bmt-field [data-list]::before { position: absolute; inset-inline-start: 0.3em; color: var(--_soft); }
.bmt-field [data-list="bullet"]::before { content: "•"; }
.bmt-field [data-list="number"] { counter-increment: bmt; }
.bmt-field [data-list="number"]::before { content: counter(bmt) "."; }
.bmt-field[data-empty]::before { content: attr(data-placeholder); position: absolute; color: var(--_soft); pointer-events: none; }
.bmt-field[data-empty]:has([data-list], [data-heading])::before { content: none; }
bloodmark-text[readonly] .bmt-bar, bloodmark-text .bmt-bar[hidden] { display: none; }
bloodmark-text:state(off) { opacity: 0.6; }
bloodmark-text:state(off) .bmt-field { cursor: default; }
::highlight(bm-linked) { background-color: color-mix(in srgb, #1769aa 28%, transparent); }
`;

let sheet: CSSStyleSheet | undefined;
/** Puts the styles in front of those of the page, so that the page has the last word. A strict page (CSP) allows this too. */
export function dress(root: Document | ShadowRoot) {
  if (!sheet) { sheet = new CSSStyleSheet(); sheet.replaceSync(`@layer bloodmark-text {${CSS_TEXT}}`); }
  if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
}

const DRAWN = {
  bold: "M6 3.5h4.5a3 3 0 0 1 0 6H6zM6 9.5h5.3a3.2 3.2 0 0 1 0 6.5H6z",
  italic: "M8 3.5h5M5 16h5M10.7 3.5 7.4 16",
  link: "M8 10.5a3 3 0 0 0 4.4.3l2-2a3 3 0 0 0-4.3-4.3l-1 1M10.5 8a3 3 0 0 0-4.4-.3l-2 2a3 3 0 0 0 4.3 4.3l1-1",
  bullet: "M7.5 5h9M7.5 10h9M7.5 15h9M3.5 5h.01M3.5 10h.01M3.5 15h.01",
  number: "M8.5 5h8M8.5 10h8M8.5 15h8M2.8 4l1-.6v3.4M2.8 13.6c.3-.9 1.9-.8 1.9.2 0 .8-1.9 1.3-1.9 2.2h2",
};
export function icon(name: keyof typeof DRAWN): SVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  svg.setAttribute("viewBox", "0 0 20 20");
  svg.setAttribute("aria-hidden", "true");
  path.setAttribute("d", DRAWN[name]);
  svg.append(path);
  return svg;
}
