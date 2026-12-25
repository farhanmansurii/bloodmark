/** Writes the numbers and dates of a spreadsheet the way people see them there. */

/** A date without a time zone, as it stands in the cell. The month counts from 1. */
export type When = { year: number; month: number; day: number; hour: number; minute: number; second: number };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** The formats that a file names only by a number. The day formats without letters here follow the computer of the reader, so they have no text of their own. */
export const BUILT_IN: Record<number, string> = {
  1: "0", 2: "0.00", 3: "#,##0", 4: "#,##0.00", 9: "0%", 10: "0.00%", 14: "date", 15: "d-mmm-yy", 16: "d-mmm", 17: "mmm-yy", 18: "h:mm AM/PM", 19: "h:mm:ss AM/PM", 20: "h:mm", 21: "h:mm:ss", 22: "date h:mm",
  ...Object.fromEntries([27, 28, 29, 30, 31, 36, 50, 51, 52, 53, 54, 57, 58].map((id) => [id, "date"])),
  37: "#,##0;(#,##0)", 38: "#,##0;(#,##0)", 39: "#,##0.00;(#,##0.00)", 40: "#,##0.00;(#,##0.00)", 45: "mm:ss", 46: "[h]:mm:ss", 47: "mm:ss", 49: "@",
};

/** The first part of a format is for numbers above 0, the second for those below. */
const sections = (format: string) => format.match(/(?:"[^"]*"|\\.|\[[^\]]*\]|[^;"\\[])+/g) ?? [""];
const bare = (format: string) => format.replace(/"[^"]*"|\\.|_.|\*./g, "").replace(/\[(?!h+\]|m+\]|s+\])[^\]]*\]/gi, "");
export const isDate = (format: string) => /[dmyhs]/i.test(bare(sections(format)[0]).replace(/general/i, ""));

const two = (n: number) => String(n).padStart(2, "0");
/** The day of a cell. Excel counts a 29 February 1900 that never was. */
export function whenOf(count: number, from1904: boolean): When {
  let seconds = Math.round((from1904 ? count + 1462 : count) * 86400);
  if (seconds < 60 * 86400) seconds += 86400;
  const date = new Date(Date.UTC(1899, 11, 30) + seconds * 1000);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate(), hour: date.getUTCHours(), minute: date.getUTCMinutes(), second: date.getUTCSeconds() };
}
export function writeDate(when: When, count: number, format: string): string {
  const { year, month, day, hour, minute, second } = when;
  const first = sections(format)[0].replace(/\[\$([^\]-]*)[^\]]*\]/g, '"$1"').replace(/\[(?!h+\]|m+\]|s+\])[^\]]*\]/gi, "");
  const parts = first.match(/"[^"]*"|\\.|_.|\*.|\[\w+\]|AM\/PM|A\/P|date|d+|m+|y+|h+|s+(?:\.0+)?|[\s\S]/gi) ?? [];
  const noon = parts.some((part) => /^(?:AM\/PM|A\/P)$/i.test(part));
  const total = Math.round(count * 86400);
  return parts.map((part, i) => {
    const key = part.toLowerCase();
    if (part[0] === '"') return part.slice(1, -1);
    if (part[0] === "\\") return part.slice(1);
    if (part[0] === "_" || part[0] === "*") return "";
    if (key === "date") return writeDate(when, count, "d mmmm yyyy");
    if (/^\[h+\]$/.test(key)) return String(Math.floor(total / 3600));
    if (/^\[m+\]$/.test(key)) return String(Math.floor(total / 60));
    if (/^\[s+\]$/.test(key)) return String(total);
    if (key === "am/pm" || key === "a/p") return hour < 12 ? part.split("/")[0] : part.split("/")[1];
    if (/^y+$/.test(key)) return key.length > 2 ? String(year) : two(year % 100);
    if (/^d+$/.test(key)) { const name = DAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]; return [String(day), two(day), name.slice(0, 3)][key.length - 1] ?? name; }
    if (/^h+$/.test(key)) { const shown = noon ? hour % 12 || 12 : hour; return key.length > 1 ? two(shown) : String(shown); }
    if (/^s/.test(key)) return key.length > 1 ? two(second) : String(second);
    if (/^m+$/.test(key)) {
      // The same letter is for minutes behind an hour or before seconds.
      const clock = (list: string[]) => list.find((one) => /^\[?[dyhms]/i.test(one) && !/^[_*"\\]/.test(one)) ?? "";
      if (key.length < 3 && (/^\[?h/i.test(clock(parts.slice(0, i).reverse())) || /^\[?s/i.test(clock(parts.slice(i + 1))))) return key.length > 1 ? two(minute) : String(minute);
      const name = MONTHS[month - 1];
      return [String(month), two(month), name.slice(0, 3), name, name[0]][key.length - 1] ?? name;
    }
    return part;
  }).join("");
}

/** Excel keeps 15 digits and shows no more. */
export const tidy = (n: number) => Number(n.toPrecision(15));
function fixed(n: number, digits: number): string {
  const moved = Math.round(Number(`${n}e${digits}`));
  return Number.isFinite(moved) && moved < 1e15 ? Number(`${moved}e-${digits}`).toFixed(digits) : n.toFixed(digits);
}
/** The number as the cell shows it. A format that is not clear here gives the plain number, so no digit is lost. */
export function writeNumber(value: number, format = ""): string {
  const plain = String(tidy(value));
  const list = sections(format), below = value < 0 && list.length > 1;
  const part = list[below ? 1 : 0].replace(/\[\$([^\]-]*)[^\]]*\]/g, '"$1"').replace(/\[(?:black|blue|cyan|green|magenta|red|white|yellow|color ?\d+)\]/gi, "").replace(/_.|\*./g, "");
  const found = /^((?:"[^"]*"|\\.|[^"\\#0?.,%[\]@A-Za-z])*)([#0?,]*[#0?])(?:\.([#0?]+))?((?:"[^"]*"|\\.|[^"\\#0?.,[\]@A-Za-z])*)$/.exec(part);
  if (!found) return plain;
  const [, before, whole, behind = "", after] = found;
  const words = (text: string) => text.replace(/"([^"]*)"|\\(.)/g, "$1$2");
  let text = fixed(tidy(Math.abs(value) * (/%/.test(after.replace(/"[^"]*"|\\./g, "")) ? 100 : 1)), behind.length);
  for (let i = behind.length; i > 0 && /[#?]/.test(behind[i - 1]) && text.endsWith("0"); i -= 1) text = text.slice(0, -1);
  let [left, right] = text.replace(/\.$/, "").split(".");
  left = left.padStart(whole.replace(/[^0]/g, "").length, "0");
  if (whole.includes(",")) left = left.replace(/\B(?=(?:\d{3})+$)/g, ",");
  const sign = value < 0 && !below && /[1-9]/.test(text) ? "-" : "";
  return `${sign}${words(before)}${left}${right ? `.${right}` : ""}${words(after)}`;
}

/** Reads a number that somebody typed as text. `null` when it is none, or when it can mean two numbers. */
export function readNumber(text: string): { number: number; percent: boolean } | null {
  let words = text.replace(/[\s\u00a0\u202f]/g, "").replace(/^([-+(]?)(?:₹|Rs\.?|INR|\$|€|£|USD|EUR|GBP)/i, "$1").replace(/(?:₹|€|£|\/-)$/, "").replace(/^\u2212/, "-");
  const percent = words.endsWith("%");
  if (percent) words = words.slice(0, -1);
  const below = /^\((.+)\)$/.exec(words);
  if (below) words = `-${below[1]}`;
  // 1,234.50 and 1,23,456 as in India. A single comma before three digits is a thousand: decimals of money have two.
  if (/^[-+]?\d{1,3}(?:,\d{2,3})*,\d{3}(?:\.\d+)?$/.test(words)) words = words.replaceAll(",", "");
  // 1.234,50
  else if (/^[-+]?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{1,2}$/.test(words)) words = words.replaceAll(".", "").replace(",", ".");
  if (!/^[-+]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(words)) return null;
  return { number: percent ? tidy(Number(words) / 100) : Number(words), percent };
}
