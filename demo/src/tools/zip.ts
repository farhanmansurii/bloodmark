/** Puts files into one ZIP without packing them smaller. The streams of a PDF are packed already. */

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1; return n; });
export function crc32(bytes: Uint8Array): number {
  let c = ~0;
  for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}

export function zip(files: { name: string; bytes: Uint8Array }[]): Uint8Array {
  const parts: Uint8Array[] = [], list: Uint8Array[] = [];
  let at = 0;
  const put = (to: Uint8Array[], bytes: Uint8Array) => { to.push(bytes); return bytes.length; };
  for (const { name, bytes } of files) {
    const title = new TextEncoder().encode(name), crc = crc32(bytes);
    // What both headers share: version, UTF-8 names, not packed, 1 January 1980, checksum, sizes.
    const shared = new DataView(new ArrayBuffer(26));
    [20, 0x800, 0, 0, 33].forEach((n, i) => shared.setUint16(i * 2, n, true));
    [crc, bytes.length, bytes.length].forEach((n, i) => shared.setUint32(10 + i * 4, n, true));
    shared.setUint16(22, title.length, true);
    const start = at, common = new Uint8Array(shared.buffer);
    at += put(parts, Uint8Array.of(80, 75, 3, 4)) + put(parts, common) + put(parts, title) + put(parts, bytes);
    const end = new DataView(new ArrayBuffer(14));
    end.setUint32(10, start, true);
    put(list, Uint8Array.of(80, 75, 1, 2, 20, 0));
    put(list, common);
    put(list, new Uint8Array(end.buffer));
    put(list, title);
  }
  const long = list.reduce((sum, part) => sum + part.length, 0), tail = new DataView(new ArrayBuffer(22));
  tail.setUint32(0, 0x06054b50, true);
  tail.setUint16(8, files.length, true);
  tail.setUint16(10, files.length, true);
  tail.setUint32(12, long, true);
  tail.setUint32(16, at, true);
  const all = new Uint8Array(at + long + 22);
  let to = 0;
  for (const part of [...parts, ...list, new Uint8Array(tail.buffer)]) { all.set(part, to); to += part.length; }
  return all;
}
