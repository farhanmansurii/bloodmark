/** PDF to JSON. Level 1 reads the embedded document. Level 2 recovers positioned text. */

const te = new TextDecoder("latin1");

function findAscii(bytes: Uint8Array, needle: string, from = 0): number {
  const n = new TextEncoder().encode(needle);
  outer: for (let i = from; i + n.length <= bytes.length; i++) {
    for (let k = 0; k < n.length; k++) if (bytes[i + k] !== n[k]) continue outer;
    return i;
  }
  return -1;
}

function readNumber(bytes: Uint8Array, at: number): number {
  let n = 0;
  let i = at;
  while (i < bytes.length && bytes[i] >= 48 && bytes[i] <= 57) {
    n = n * 10 + (bytes[i] - 48);
    i += 1;
  }
  return n;
}

/** Exact recovery of JSON embedded by this engine under `/A4JSON`. */
export function pdfToJson(pdf: Uint8Array): unknown {
  const marker = findAscii(pdf, "/A4JSON ");
  if (marker < 0) throw new Error("pdf has no embedded document json");
  const obj = readNumber(pdf, marker + 8);
  const label = `\n${obj} 0 obj`;
  const objAt = findAscii(pdf, label);
  if (objAt < 0) throw new Error("embedded document object missing");
  const lenAt = findAscii(pdf, "/Length ", objAt);
  if (lenAt < 0) throw new Error("embedded document length missing");
  const length = readNumber(pdf, lenAt + 8);
  const streamAt = findAscii(pdf, "stream\n", objAt);
  if (streamAt < 0) throw new Error("embedded document stream missing");
  const start = streamAt + 7;
  const json = new TextDecoder().decode(pdf.subarray(start, start + length));
  return JSON.parse(json);
}

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    const zlib = await import("node:zlib");
    return new Uint8Array(zlib.inflateSync(bytes));
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function decodePdfString(raw: string): string {
  return raw.replace(/\\([nrt\\()])/g, (_, ch: string) => ({ n: "\n", r: "\r", t: "\t", "\\": "\\", "(": "(", ")": ")" }[ch] ?? ch));
}

type Placed = { text: string; x: number; y: number; size: number };

function readLiteral(src: string, at: number): { text: string; next: number } {
  let i = at + 1;
  let text = "";
  while (i < src.length && src[i] !== ")") {
    if (src[i] === "\\" && i + 1 < src.length) {
      text += src[i] + src[i + 1];
      i += 2;
      continue;
    }
    text += src[i];
    i += 1;
  }
  return { text: decodePdfString(text), next: i + 1 };
}

function collectText(content: string, pageH: number): Placed[] {
  const out: Placed[] = [];
  let x = 0;
  let y = 0;
  let size = 12;
  const tokens = content.match(/\/[A-Za-z0-9]+|\((?:\\.|[^\\)])*\)|-?\d*\.?\d+|Tj|TJ|Td|TD|Tm|Tf|BT|ET|re/g) ?? [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === "Tf" && i >= 1) size = Number(tokens[i - 1]) || size;
    if ((tok === "Td" || tok === "TD") && i >= 2) {
      x += Number(tokens[i - 2]) || 0;
      y += Number(tokens[i - 1]) || 0;
    }
    if (tok === "Tm" && i >= 6) {
      x = Number(tokens[i - 2]) || 0;
      y = Number(tokens[i - 1]) || 0;
    }
    if (tok === "Tj" && i >= 1 && tokens[i - 1].startsWith("(")) {
      const lit = readLiteral(tokens[i - 1], 0);
      if (lit.text) out.push({ text: lit.text, x, y: pageH - y - size, size });
    }
  }
  return out;
}

/** Best-effort positioned text from a digital PDF. Embedded engine documents use `pdfToJson`. */
export async function pdfToJsonBestEffort(pdf: Uint8Array): Promise<unknown> {
  try {
    return pdfToJson(pdf);
  } catch {
    // Fall through to content-stream recovery.
  }
  const raw = te.decode(pdf);
  const pageH = 841.89;
  const elements: Record<string, unknown>[] = [];
  let search = 0;
  while (search < raw.length) {
    const streamAt = raw.indexOf("stream", search);
    if (streamAt < 0) break;
    const dict = raw.slice(Math.max(0, streamAt - 400), streamAt);
    let dataStart = streamAt + 6;
    if (raw[dataStart] === "\r") dataStart += 1;
    if (raw[dataStart] === "\n") dataStart += 1;
    const end = raw.indexOf("endstream", dataStart);
    if (end < 0) break;
    let payload = pdf.subarray(dataStart, end);
    if (dict.includes("/FlateDecode")) {
      try {
        payload = await inflate(payload);
      } catch {
        search = end + 9;
        continue;
      }
    }
    const content = te.decode(payload);
    if (content.includes("BT") && content.includes("Tj")) {
      for (const item of collectText(content, pageH)) {
        elements.push({
          type: "text",
          x: Math.round(item.x * 100) / 100,
          y: Math.round(item.y * 100) / 100,
          text: item.text,
          font: "Helvetica",
          font_size: item.size,
          wrap: false,
        });
      }
    }
    search = end + 9;
  }
  return { version: 1, pages: [{ size: "A4", elements }] };
}
