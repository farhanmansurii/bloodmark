/** Rich text and mention helpers. Mentions stay structured nodes, not plain text. */

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Element = { type: string; text?: Json; paragraphs?: Json; [key: string]: Json | undefined };

export type MentionKind = string;

export type TextRun = {
  /** `page` and `pages` print the number of the page and how many there are. */
  type?: "mention" | "page" | "pages";
  text?: string;
  kind?: MentionKind;
  id?: string;
  label?: string;
  data?: Json;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
  highlight?: string;
  size?: number;
  font?: string;
  position?: "super" | "sub";
  letter_spacing?: number;
  link?: string;
};

export type Paragraph = {
  align?: string;
  line_height?: number;
  space_before?: number;
  space_after?: number;
  list?: string;
  /** From 1 to 3, for a list inside a list. */
  level?: number;
  checked?: boolean;
  quote?: boolean;
  runs: TextRun[];
};

export type MentionTrigger = { trigger: string; kind: MentionKind };

export type MentionItem = {
  id: string;
  label: string;
  kind: MentionKind;
  meta?: string;
  icon?: string;
  data?: Json;
};

export type MentionProvider = (
  query: string,
  kind: MentionKind,
) => MentionItem[] | Promise<MentionItem[]>;

export const DEFAULT_MENTION_TRIGGERS: MentionTrigger[] = [
  { trigger: "@", kind: "person" },
  { trigger: "#", kind: "tag" },
  { trigger: "{{", kind: "field" },
];

export const MENTION_CLIPBOARD = "application/x-page-mentions";

export function runLabel(run: TextRun): string {
  if (run.type === "mention") return run.label || run.text || "";
  return run.text || "";
}

export function isMention(run: TextRun): boolean {
  return run.type === "mention";
}

export function elementParagraphs(el: Element): Paragraph[] {
  if (Array.isArray(el.paragraphs)) {
    return (el.paragraphs as Paragraph[]).map((para) => ({
      ...para,
      runs: Array.isArray(para.runs) ? para.runs.map((run) => ({ ...run })) : [],
    }));
  }
  return [{ runs: [{ text: String(el.text ?? "") }] }];
}

export function plainText(paras: Paragraph[]): string {
  return paras.map((para) => para.runs.map(runLabel).join("")).join("\n");
}

const LOOK = [
  ...["bold", "italic", "underline", "strike", "color", "highlight"],
  ...["size", "font", "position", "letter_spacing", "link"],
];

/** Letters. Mentions and the number of a page are one piece each. */
export const isWords = (run: TextRun) => !["mention", "page", "pages"].includes(run.type);

const sameTextStyle = (a: TextRun, b: TextRun): boolean =>
  isWords(a) && isWords(b) && LOOK.every((key) => (a[key] || "") === (b[key] || ""));

/** Join neighboring text runs that share a style. Mentions stay separate nodes. */
export function mergeRuns(paras: Paragraph[]): Paragraph[] {
  return paras.map((para) => {
    const runs: TextRun[] = [];
    for (const run of para.runs) {
      const prev = runs[runs.length - 1];
      if (prev && sameTextStyle(prev, run)) {
        prev.text = (prev.text || "") + (run.text || "");
        continue;
      }
      if (isWords(run) && runLabel(run).length === 0 && para.runs.length > 1) continue;
      runs.push({ ...run });
    }
    return { ...para, runs: runs.length ? runs : [{ text: "" }] };
  });
}

function styleAt(paras: Paragraph[], index: number): TextRun {
  let offset = 0;
  for (let pi = 0; pi < paras.length; pi++) {
    for (const run of paras[pi].runs) {
      const label = runLabel(run);
      if (!isMention(run) && index >= offset && index <= offset + label.length) {
        const {
          text: _text,
          type: _type,
          kind: _kind,
          id: _id,
          label: _label,
          data: _data,
          ...style
        } = run;
        return style;
      }
      offset += label.length;
    }
    offset += 1;
  }
  return {};
}

function sliceParagraphs(paras: Paragraph[], from: number, to: number): Paragraph[] {
  const plain = plainText(paras);
  const start = Math.max(0, Math.min(from, plain.length));
  const end = Math.max(start, Math.min(to, plain.length));
  const out: Paragraph[] = [];
  let offset = 0;
  for (let pi = 0; pi < paras.length; pi++) {
    const runs: TextRun[] = [];
    for (const run of paras[pi].runs) {
      const label = runLabel(run);
      const runStart = offset;
      const runEnd = offset + label.length;
      offset = runEnd;
      if (runEnd <= start || runStart >= end) continue;
      if (isMention(run)) {
        if (runStart >= start && runEnd <= end) runs.push({ ...run });
        continue;
      }
      const localFrom = Math.max(0, start - runStart);
      const localTo = Math.min(label.length, end - runStart);
      if (localTo > localFrom) runs.push({ ...run, text: label.slice(localFrom, localTo) });
    }
    if (pi < paras.length - 1) {
      const breakAt = offset;
      offset += 1;
      if (breakAt >= start && breakAt < end) out.push({ ...paras[pi], runs });
      else if (runs.length) out.push({ ...paras[pi], runs });
    } else if (runs.length || out.length === 0) {
      out.push({ ...paras[pi], runs: runs.length ? runs : [{ text: "" }] });
    }
  }
  return out.length ? out : [{ runs: [{ text: "" }] }];
}

/** Rebuild paragraphs from edited plain text, keeping mention nodes and run styles outside the edited span. */
export function reconcileMentions(previous: Paragraph[], nextPlain: string): Paragraph[] {
  const old = plainText(previous);
  if (old === nextPlain)
    return mergeRuns(
      previous.map((para) => ({ ...para, runs: para.runs.map((run) => ({ ...run })) })),
    );
  let prefix = 0;
  while (prefix < old.length && prefix < nextPlain.length && old[prefix] === nextPlain[prefix])
    prefix += 1;
  let suffix = 0;
  while (
    suffix < old.length - prefix &&
    suffix < nextPlain.length - prefix &&
    old[old.length - 1 - suffix] === nextPlain[nextPlain.length - 1 - suffix]
  )
    suffix += 1;
  const inserted = nextPlain.slice(prefix, nextPlain.length - suffix);
  const head = sliceParagraphs(previous, 0, prefix);
  const tail = sliceParagraphs(previous, old.length - suffix, old.length);
  const style = styleAt(previous, Math.max(0, prefix - 1));
  const middle = inserted
    .split("\n")
    .map((line) => ({ runs: line ? [{ text: line, ...style }] : [{ text: "", ...style }] }));
  const merged = [...head];
  const last = merged[merged.length - 1];
  const firstMid = middle[0];
  last.runs = [...last.runs, ...firstMid.runs].filter(
    (run) => runLabel(run).length > 0 || isMention(run),
  );
  for (let i = 1; i < middle.length; i++) merged.push(middle[i]);
  const firstTail = tail[0];
  const dest = merged[merged.length - 1];
  dest.runs = [...dest.runs, ...firstTail.runs].filter(
    (run) => runLabel(run).length > 0 || isMention(run),
  );
  for (let i = 1; i < tail.length; i++) merged.push(tail[i]);
  if (merged.every((para) => para.runs.length === 0)) return [{ runs: [{ text: "" }] }];
  return mergeRuns(
    merged.map((para) => ({ ...para, runs: para.runs.length ? para.runs : [{ text: "" }] })),
  );
}

export function applyStyle(
  paras: Paragraph[],
  start: number,
  end: number,
  patch: Partial<TextRun>,
): Paragraph[] {
  const from = Math.max(0, Math.min(start, end));
  const to = Math.max(start, end);
  if (from === to)
    return mergeRuns(
      paras.map((para) => ({ ...para, runs: para.runs.map((run) => ({ ...run, ...patch })) })),
    );
  let offset = 0;
  return mergeRuns(
    paras.map((para, pi) => {
      const runs: TextRun[] = [];
      for (const run of para.runs) {
        const label = runLabel(run);
        const runStart = offset;
        const runEnd = offset + label.length;
        offset = runEnd;
        if (isMention(run) || runEnd <= from || runStart >= to) {
          runs.push({ ...run });
          continue;
        }
        if (!isWords(run)) {
          runs.push({ ...run, ...patch });
          continue;
        }
        const localFrom = Math.max(0, from - runStart);
        const localTo = Math.min(label.length, to - runStart);
        if (localFrom > 0) runs.push({ ...run, text: label.slice(0, localFrom), type: undefined });
        runs.push({ ...run, type: undefined, text: label.slice(localFrom, localTo), ...patch });
        if (localTo < label.length)
          runs.push({ ...run, text: label.slice(localTo), type: undefined });
      }
      if (pi < paras.length - 1) offset += 1;
      return { ...para, runs };
    }),
  );
}

export function clipboardPayload(paras: Paragraph[]): { text: string; mentions: string } {
  return { text: plainText(paras), mentions: JSON.stringify({ paragraphs: paras }) };
}

export function parseMentionClipboard(raw: string): Paragraph[] | null {
  try {
    const parsed = JSON.parse(raw) as { paragraphs?: Paragraph[] };
    if (!parsed || !Array.isArray(parsed.paragraphs)) return null;
    return parsed.paragraphs;
  } catch {
    return null;
  }
}

export function findMentionQuery(
  text: string,
  caret: number,
  triggers: MentionTrigger[] = DEFAULT_MENTION_TRIGGERS,
): { kind: string; query: string; start: number; trigger: string } | null {
  const before = text.slice(0, caret);
  let best: { kind: string; query: string; start: number; trigger: string } | null = null;
  for (const item of triggers) {
    const at = before.lastIndexOf(item.trigger);
    if (at < 0) continue;
    if (at > 0 && !/\s/.test(before[at - 1]) && item.trigger !== "{{") continue;
    const query = before.slice(at + item.trigger.length);
    if (query.includes("\n") || /\s/.test(query)) continue;
    if (!best || at > best.start)
      best = { kind: item.kind, query, start: at, trigger: item.trigger };
  }
  return best;
}

export function insertMention(
  paras: Paragraph[],
  caret: number,
  replaceFrom: number,
  item: MentionItem,
): { paragraphs: Paragraph[]; caret: number } {
  const plain = plainText(paras);
  const nextPlain = plain.slice(0, replaceFrom) + item.label + plain.slice(caret);
  const rebuilt = reconcileMentions(paras, nextPlain);
  const url = (item.data as { url?: Json } | null | undefined)?.url;
  // A document has no mention `data`. Only its link is printed.
  const mention: TextRun = {
    type: "mention",
    kind: item.kind,
    id: item.id,
    label: item.label,
    ...(typeof url === "string" ? { link: url } : {}),
  };
  let seen = 0;
  const target = replaceFrom;
  for (const para of rebuilt) {
    for (let i = 0; i < para.runs.length; i++) {
      const label = runLabel(para.runs[i]);
      if (seen === target && !isMention(para.runs[i]) && label.startsWith(item.label)) {
        const rest = label.slice(item.label.length);
        para.runs.splice(i, 1, mention, ...(rest ? [{ text: rest }] : []));
        return { paragraphs: mergeRuns(rebuilt), caret: replaceFrom + item.label.length };
      }
      if (seen <= target && target < seen + label.length && !isMention(para.runs[i])) {
        const local = target - seen;
        const before = label.slice(0, local);
        const after = label.slice(local);
        const inserted: TextRun[] = [];
        if (before) inserted.push({ ...para.runs[i], text: before });
        inserted.push(mention);
        if (after.startsWith(item.label)) {
          const rest = after.slice(item.label.length);
          if (rest) inserted.push({ ...para.runs[i], text: rest });
        } else if (after) inserted.push({ ...para.runs[i], text: after });
        para.runs.splice(i, 1, ...inserted);
        return { paragraphs: mergeRuns(rebuilt), caret: replaceFrom + item.label.length };
      }
      seen += label.length;
    }
    seen += 1;
  }
  return {
    paragraphs: reconcileMentions([...paras, { runs: [mention] }], nextPlain),
    caret: replaceFrom + item.label.length,
  };
}

export function mentionsIn(paras: Paragraph[]): TextRun[] {
  const out: TextRun[] = [];
  for (const para of paras) {
    for (const run of para.runs) if (isMention(run)) out.push(run);
  }
  return out;
}

export function mentionAt(paras: Paragraph[], index: number): TextRun | null {
  let seen = 0;
  for (const para of paras) {
    for (const run of para.runs) {
      const label = runLabel(run);
      if (index >= seen && index < seen + label.length) return isMention(run) ? run : null;
      seen += label.length;
    }
    seen += 1;
  }
  return null;
}

export function filterMentions(items: MentionItem[], query: string): MentionItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items.filter(
    (item) =>
      item.label.toLowerCase().includes(q) ||
      item.id.toLowerCase().includes(q) ||
      (item.meta || "").toLowerCase().includes(q),
  );
}
