/** Who gets a document, and where the documents lie, so that from far away they are the paragraph mark. */

import { surface } from "./surface";

/** The space between two sheets, as a part of a sheet. */
export const GAP = 0.03;
/** All sheets of the wall. `home` is the one the story begins and ends with, and `sign` is where the paragraph mark lies in the window. */
export type Field = { W: number; H: number; across: number; home: number; sign: { left: number; top: number; scale: number } };

/** Outside the mark, in its body, or in its drop. */
export type Kind = 0 | 1 | 2;
const BODY = "M82 14H184V36H170V126H148V36H128V186H106V110H82A48 48 0 0 1 82 14Z";
const DROP = "M159 134C159 134 141 156 141 170A18 18 0 0 0 177 170C177 156 159 134 159 134Z";

export function crowd(W: number, H: number, across: number, wide: boolean, foot: number) {
  // The mark is 150 by 174. Wide, it stands beside the words. Narrow, it stands above them.
  const tall = wide ? H * 0.84 : Math.min((H - foot) * 0.86, ((W * 0.88) / 150) * 174);
  const scale = tall / 174;
  const left = wide ? Math.min(W * 0.7, W - 40 - 75 * scale) - 75 * scale : (W - 150 * scale) / 2;
  const top = wide ? (H - tall) / 2 : (H - foot - tall) / 2;
  const fine = 6, size = across * fine, canvas = surface(size, size);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const covered = (path: string) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.setTransform((scale * size) / W, 0, 0, (scale * size) / H, ((left - 34 * scale) * size) / W, ((top - 14 * scale) * size) / H);
    ctx.fill(new Path2D(path));
    const alpha = ctx.getImageData(0, 0, size, size).data;
    return (id: number) => {
      let sum = 0;
      for (let y = 0; y < fine; y++) for (let x = 0; x < fine; x++) sum += alpha[((Math.floor(id / across) * fine + y) * size + (id % across) * fine + x) * 4 + 3];
      return sum / (fine * fine * 255);
    };
  };
  // 4 is added for a sheet with a small piece of the edge of the mark, and 8 for one with a large piece.
  const kinds = new Uint8Array(across * across);
  // Both shapes share one canvas, so the first is read out before the second is drawn.
  const body = covered(BODY);
  for (let id = 0; id < kinds.length; id++) { const part = body(id); kinds[id] = Number(part > 0.5) + (part > 0.01 && part < 0.99 ? (part > 0.5 ? 8 : 4) : 0); }
  const drop = covered(DROP);
  for (let id = 0; id < kinds.length; id++) { const part = drop(id); if (part > 0.01) kinds[id] = 2 + (part < 0.5 ? 4 : part < 0.99 ? 8 : 0); }
  const cell = (x: number, y: number) => Math.floor(((top + (y - 14) * scale) / H) * across) * across + Math.floor(((left + (x - 34) * scale) / W) * across);
  return { kinds, home: cell(159, 168), sign: { left, top, scale } };
}

/** The outline of the mark as it goes over one sheet: its body, or its drop. */
export function piece({ W, H, across, sign: { left, top, scale } }: Field, id: number, kind: Kind) {
  const big = across * (1 + GAP), k = scale * big, col = id % across, row = Math.floor(id / across);
  const x = (n: number) => ((left + (n - 34) * scale) * big) - (col * (1 + GAP) + GAP / 2) * W, y = (n: number) => ((top + (n - 14) * scale) * big) - (row * (1 + GAP) + GAP / 2) * H;
  const lay = (path: string) => path.replace(/([MLHVCA])([^A-Z]*)/g, (_, letter: string, rest: string) => {
    const n = rest.trim().split(/[ ,]+/).map(Number);
    if (letter === "H") return `H${x(n[0])}`;
    if (letter === "V") return `V${y(n[0])}`;
    if (letter === "A") return `A${n[0] * k} ${n[1] * k} 0 ${n[3]} ${n[4]} ${x(n[5])} ${y(n[6])}`;
    return letter + n.map((one, i) => (i % 2 ? y(one) : x(one))).join(" ");
  });
  return lay(kind === 2 ? DROP : BODY);
}

const NAMES = "Zoë Nils José Femke Yusuf Meera Oskar Priya Tomás Ingrid Kofi Leila Mateo Hana Søren Amara Chidi Elif Rohan Greta Omar Lucía Anders Noor Pablo Freya Dev Mira Jonas Aisha Emil Tara Hugo Nadia Ravi Clara Idris Maja Felix Sana Bruno Kiran Astrid Malik Rosa Arjun Lena Tariq Vera Samir Edith Neel Björn Fatima Leo Anika Marco Zara Otto Divya Ines Karim Ruth Vikram Alma Hamid Nora Ishaan Petra Ali Sofia Karan Britta Musa Elena Aditya Runa Farid Ida Gopal Marta Javed Signe Nikhil Olga Rafiq Tove Manish Paula Salma Erik Usha Dario Yara Simon Lata Farah Klaus Reena Abel Mina Rasmus Geeta Pia Imran Agnes Suresh Lara Bilal Karin Anil Dora Șerban Çelik Łucja Ådne Émile Ōta Žana Íris".split(" ");

const FAMILIES = "Berg Rossi Khan Novak Silva Patel Weber Costa Lind Mehta Okafor Moreau Haas Tanaka Diaz Kaya Olsen Rao Bauer Lopez Adeyemi Dubois Shah Nowak Marino Iyer Falk Mbeki Romero Sato Winter Nair Ferrari".split(" ");

/** Who gets the document, and what its amount is. */
export const guest = (id: number, across: number) => ({
  name: `${NAMES[(id * 37 + Math.floor(id / across) * 11 + ((id * id) % 53)) % NAMES.length]} ${FAMILIES[(id * 17 + Math.floor(id / 7)) % FAMILIES.length]}`,
  due: (((Math.imul(id + 1, 2654435761) ^ (id * 40503)) >>> 7) % 987000 + 12000) / 100,
});
