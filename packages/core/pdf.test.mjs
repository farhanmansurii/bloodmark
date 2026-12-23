import { pdfToJson, pdfToJsonBestEffort } from "./src/pdf.ts";
import { readFileSync } from "node:fs";

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const pdf = new Uint8Array(readFileSync("/tmp/mention-bounds.pdf"));
const doc = pdfToJson(pdf);
assert(doc.pages[0].elements[0].paragraphs[0].runs[1].label === "Ada Lovelace", "level 1 recovers mention");

const recovered = await pdfToJsonBestEffort(pdf);
assert(recovered.pages[0].elements[0].paragraphs[0].runs[1].id === "u1", "best effort prefers embedded json");

const plain = new TextEncoder().encode("%PDF-1.7\n1 0 obj\n<< /Length 44 >>\nstream\nBT /F1 12 Tf 40 700 Td (Hello PDF) Tj ET\nendstream\n");
const loose = await pdfToJsonBestEffort(plain);
assert(loose.pages[0].elements.some((el) => el.text === "Hello PDF"), "level 2 recovers positioned text");

console.log("pdf json ok");
