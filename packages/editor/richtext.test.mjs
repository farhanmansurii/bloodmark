import {
  applyStyle,
  clipboardPayload,
  elementParagraphs,
  findMentionQuery,
  insertMention,
  mergeRuns,
  parseMentionClipboard,
  plainText,
  reconcileMentions,
} from "./richtext.ts";

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const el = {
  type: "text",
  paragraphs: [
    {
      runs: [
        { text: "Hi " },
        {
          type: "mention",
          kind: "person",
          id: "u1",
          label: "Ada Lovelace",
          data: { url: "https://example.com/ada" },
        },
        { text: "!" },
      ],
    },
  ],
};

const paras = elementParagraphs(el);
assert(plainText(paras) === "Hi Ada Lovelace!", "plain text keeps labels");

const kept = reconcileMentions(paras, "Hi Ada Lovelace?");
assert(
  kept[0].runs.some((run) => run.type === "mention" && run.id === "u1"),
  "reconcile keeps mention",
);
const styledPrev = [
  { runs: [{ text: "Hello editor", bold: true, italic: true, underline: true }] },
];
const typed = reconcileMentions(styledPrev, "Hello editor @");
assert(
  typed[0].runs.every((run) => run.bold && run.italic && run.underline),
  "typing keeps the surrounding style",
);
assert(plainText(typed) === "Hello editor @", "typing keeps the new characters");
assert(typed[0].runs.length === 1, "typing keeps one styled run");

let typedChars = [{ runs: [{ text: "" }] }];
for (const ch of "Hello editor") {
  typedChars = reconcileMentions(typedChars, plainText(typedChars) + ch);
}
assert(typedChars[0].runs.length === 1, "character typing stays one run");
assert(typedChars[0].runs[0].text === "Hello editor", "character typing keeps the text");

const dropped = reconcileMentions(paras, "Hi Ada?");
assert(!dropped[0].runs.some((run) => run.type === "mention"), "edited label drops mention");

const styled = applyStyle(paras, 0, 2, { bold: true });
assert(
  styled[0].runs[0].bold === true && styled[0].runs[0].text === "Hi",
  "style splits the selected run",
);
const restyled = applyStyle(typedChars, 0, 12, { italic: true });
assert(
  restyled[0].runs.length === 1 && restyled[0].runs[0].italic === true,
  "styling a full selection keeps one run",
);

const query = findMentionQuery("Hello @ad", 9);
assert(query && query.kind === "person" && query.query === "ad", "at trigger");
const field = findMentionQuery("Total {{cus", 11);
assert(field && field.kind === "field" && field.query === "cus", "field trigger");

const inserted = insertMention([{ runs: [{ text: "Hi @ad" }] }], 6, 3, {
  id: "u1",
  label: "Ada Lovelace",
  kind: "person",
});
assert(plainText(inserted.paragraphs) === "Hi Ada Lovelace", "insert replaces the query");
assert(
  inserted.paragraphs[0].runs.some((run) => run.type === "mention" && run.id === "u1"),
  "insert stores a mention node",
);
const linked = insertMention([{ runs: [{ text: "@ad" }] }], 3, 0, {
  id: "u1",
  label: "Ada",
  kind: "person",
  data: { url: "https://example.com/ada" },
});
assert(
  linked.paragraphs[0].runs[0].link === "https://example.com/ada" &&
    !("data" in linked.paragraphs[0].runs[0]),
  "a document keeps the link of a mention, not its data",
);

const clip = clipboardPayload(paras);
const round = parseMentionClipboard(clip.mentions);
assert(round && plainText(round) === clip.text, "clipboard round trip");
assert(round[0].runs[1].type === "mention", "clipboard keeps mention nodes");

const foot = [
  { text: "Page " },
  { type: "page" },
  { type: "pages" },
  { text: "m" },
  { text: "2", position: "super" },
  { text: "!", highlight: "#fff3a3" },
];
assert(
  JSON.stringify(mergeRuns([{ runs: foot }])[0].runs) === JSON.stringify(foot),
  "the number of a page and every look stay a run of their own",
);

console.log("richtext ok");
