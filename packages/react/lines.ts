/** Draws the lines of a rich text. Each line is a block of its own, and the lines of a list stand in a group, so a screen reader can tell what they are. */

import { runLabel, type Block, type TextRun } from "@bloodmark/editor";
import { linesOf } from "./field.ts";

/** What each line on the page was made from. A line that did not change stays, so a long text is as quick as a short one. */
const made = new WeakMap<Node, Block>();
const wordsOf = ({ runs }: Block) => runs.map(runLabel).join("");

/** The look that each part of a line was made with. Parts that the browser made are not in here, so they never stay. */
const looks = new WeakMap<Node, string>();
const lookOf = ({ bold, italic, link }: TextRun) => `${bold ? 1 : 0}${italic ? 1 : 0}${link ?? ""}`;
function makePart(run: TextRun) {
  const part = document.createElement("span");
  part.textContent = runLabel(run);
  if (run.bold) part.dataset.bold = "";
  if (run.italic) part.dataset.italic = "";
  if (run.link) part.title = part.dataset.link = run.link;
  looks.set(part, lookOf(run));
  return part;
}
const isPart = (node: Node | undefined, run: TextRun | undefined) =>
  !!node && !!run && looks.get(node) === lookOf(run) && node.childNodes.length === 1 && node.firstChild instanceof Text && node.firstChild.data === runLabel(run);

/** Changes only the parts between the first and the last one that differ. In a paragraph of thousands of words that is most of the time of a key press. */
function mend(line: HTMLElement, block: Block): HTMLElement {
  const runs = block.runs.filter(runLabel), nodes = [...line.childNodes];
  let same = 0, tail = 0;
  while (isPart(nodes[same], runs[same])) same += 1;
  while (tail < Math.min(nodes.length, runs.length) - same && isPart(nodes.at(-1 - tail), runs.at(-1 - tail))) tail += 1;
  const next = nodes[nodes.length - tail] ?? null;
  for (const node of nodes.slice(same, nodes.length - tail)) node.remove();
  for (const run of runs.slice(same, runs.length - tail)) line.insertBefore(makePart(run), next);
  if (!line.firstChild) line.append(document.createElement("br"));
  made.set(line, block);
  return line;
}

function makeLine(block: Block): HTMLElement {
  const { runs, list, heading } = block;
  const line = document.createElement("div");
  if (list) line.dataset.list = list;
  if (heading) line.dataset.heading = String(heading);
  // Only roles, because the styles that a page has for its own headings and lists must not reach the text.
  if (list) line.role = "listitem";
  else if (heading) { line.role = "heading"; line.ariaLevel = String(heading); }
  line.append(...runs.filter(runLabel).map(makePart));
  // A line without words needs something that gives it a height.
  if (!line.firstChild) line.append(document.createElement("br"));
  made.set(line, block);
  return line;
}

/** Leaves the nodes that are in their place already. */
function put(parent: Node, nodes: Node[]) {
  nodes.forEach((node, i) => { if (parent.childNodes[i] !== node) parent.insertBefore(node, parent.childNodes[i] ?? null); });
  while (parent.childNodes.length > nodes.length) parent.lastChild!.remove();
}

export function drawLines(field: HTMLElement, blocks: Block[]) {
  const old = new Map<Block, HTMLElement>();
  const lines = linesOf(field), stay = new Set(blocks);
  for (const line of lines) {
    const block = made.get(line);
    // The browser changed the words of the line where people type.
    if (block && line.textContent === wordsOf(block)) old.set(block, line as HTMLElement);
  }
  const groups = new Set<Node>();
  const all: { node: Node; lines?: Node[]; list?: string }[] = [];
  /** The line where people type stands in the same place as before, with other words. */
  const mendAt = (block: Block, i: number) => {
    const line = lines[i] as HTMLElement, was = line && made.get(line);
    return was && !stay.has(was) && was.list === block.list && was.heading === block.heading ? mend(line, block) : undefined;
  };
  for (const [i, block] of blocks.entries()) {
    const line = old.get(block) ?? mendAt(block, i) ?? makeLine(block);
    old.delete(block);
    if (!block.list) { all.push({ node: line }); continue; }
    if (all.at(-1)?.list !== block.list) {
      let group = line.parentElement;
      if (!group || group === field || groups.has(group)) { group = document.createElement("div"); group.role = "list"; }
      groups.add(group);
      all.push({ node: group, lines: [], list: block.list });
    }
    all.at(-1)!.lines!.push(line);
  }
  put(field, all.map(({ node }) => node));
  for (const { node, lines } of all) if (lines) put(node, lines);
  field.toggleAttribute("data-empty", !field.textContent);
}
