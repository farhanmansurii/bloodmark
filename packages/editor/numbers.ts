/** Numbers as they stand in print: `1,234.50`, `₹2,94,000`, `45 km`, `(12.5)`. They are counted in whole billionths, so a total is exact. */

export type Exact = bigint;

/** How a number is written. */
export type Print = {
  /** What stands before and after the digits, such as a money sign or a unit. */
  before: string;
  after: string;
  /** Digits after the point. */
  decimals: number;
  point: "." | ",";
  /** The sign between groups of digits. Empty when there are no groups. */
  group: string;
  /** Groups of two before the last three, as in 2,94,000. */
  lakh: boolean;
  /** Below zero with brackets, as in (12.50). */
  brackets: boolean;
};

const DIGITS = 9;
const ONE = 10n ** BigInt(DIGITS);

const MONEY = String.raw`(?:\p{Lu}{0,3}\p{Sc}|Rs\.?|INR|USD|EUR|GBP|CHF|AED|AUD|CAD|SGD|JPY)`;
/** A word after a number is its unit, but not in "12 March", "3 pm" or "2nd". */
const UNIT = String.raw`(?:[%‰]|°\p{L}?|(?!(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|(?:st|nd|rd|th|am|pm)$)\p{L}{1,8}[²³]?(?:/\p{L}{1,6}[²³]?)?|\p{Sc})`;
const NUMBER = new RegExp(String.raw`^(\()?([-−+]?)\s?(${MONEY}\s?)?([-−+]?)(\d(?:[\d.,'’\u00a0\u202f ]*\d)?|\.\d+)(\s?${UNIT})?(\))?$`, "iu");

const THREES = /^\d{1,3}(?:(\D)\d{3})(?:\1\d{3})*$/;
const LAKHS = /^\d{1,2}(?:(\D)\d{2})(?:\1\d{2})*\1\d{3}$/;

/** A comma or a dot is the decimal point in some countries and a gap in others. The other numbers around it tell. */
export function pointIn(texts: string[]): "." | "," {
  const comma = texts.some((text) => /\d,(?:\d{1,2}|\d{4,})(?![\d,])|\.\d{3},\d/.test(text));
  return comma && !texts.some((text) => /\d\.\d{1,2}(?!\d)|,\d{3}\.\d/.test(text)) ? "," : ".";
}

type Read = { value: Exact; print: Print } | null;
/** A table asks for the same numbers again with every letter that people type. */
let known = new Map<string, Read>();

/** Reads a printed number. `null` for a date, a code such as 007, a phone number and for words. */
export function readNumber(text: string, point: "." | "," = "."): Read {
  const key = point + text;
  let read = known.get(key);
  if (read === undefined) {
    if (known.size > 20_000) known = new Map();
    known.set(key, read = parse(text, point));
  }
  return read;
}
function parse(text: string, point: "." | ","): Read {
  const hit = NUMBER.exec(text.trim());
  if (!hit) return null;
  const [, open, sign, money = "", late, digits, unit = "", close] = hit;
  if (Boolean(open) !== Boolean(close) || (sign && late)) return null;
  const isGrouped = (sign: string) => {
    const parts = THREES.exec(digits) ?? LAKHS.exec(digits);
    return parts?.[1] === sign;
  };
  const [dot, comma] = [digits.lastIndexOf("."), digits.lastIndexOf(",")];
  const mark = dot >= 0 && comma >= 0 ? (dot > comma ? "." : ",")
    : comma >= 0 ? (isGrouped(",") && (point === "." || comma !== digits.indexOf(",")) ? "" : ",")
    : dot >= 0 ? (isGrouped(".") && (point === "," || dot !== digits.indexOf(".")) ? "" : ".") : "";
  const at = mark ? digits.lastIndexOf(mark) : digits.length;
  const [whole, part] = [digits.slice(0, at), digits.slice(at + 1).trimEnd()];
  const lakh = LAKHS.test(whole) && !THREES.test(whole);
  const group = /\D/.exec(whole)?.[0] ?? "";
  if (/\D/.test(part) || (group && !lakh && !THREES.test(whole)) || /^0\d/.test(whole)) return null;
  const amount = BigInt(whole.replace(/\D/g, "") + part.slice(0, DIGITS).padEnd(DIGITS, "0"));
  const below = open || [sign, late].some((one) => one === "-" || one === "−");
  return {
    value: below ? -amount : amount,
    print: { before: money, after: unit, decimals: part.length, point: mark === "," || (!mark && group === ".") ? "," : ".", group, lakh, brackets: Boolean(open) },
  };
}

/** Half goes away from zero, as people round. */
export function round(value: Exact, decimals: number): Exact {
  const step = 10n ** BigInt(Math.max(0, DIGITS - decimals));
  const half = value < 0n ? -step / 2n : step / 2n;
  return ((value + half) / step) * step;
}

export function writeNumber(value: Exact, { before, after, decimals, point, group, lakh, brackets }: Print): string {
  const rounded = round(value, decimals);
  const digits = String(rounded < 0n ? -rounded : rounded).padStart(DIGITS + 1, "0");
  const whole = digits.slice(0, -DIGITS).replace(lakh ? /\d(?=(?:\d\d)+\d$)/g : /\d(?=(?:\d{3})+$)/g, `$&${group}`);
  const text = before + whole + (decimals ? point + digits.slice(-DIGITS).padEnd(decimals, "0").slice(0, decimals) : "") + after;
  return rounded < 0n ? (brackets ? `(${text})` : `-${text}`) : text;
}

/** The digits after the point that a value needs. */
export const decimalsOf = (value: Exact) => String((value < 0n ? -value : value) % ONE).padStart(DIGITS, "0").replace(/0+$/, "").length;

export const times = (a: Exact, b: Exact): Exact => (a * b) / ONE;
export const over = (a: Exact, b: Exact): Exact => (a * ONE) / b;
export const exact = (count: number): Exact => BigInt(count) * ONE;
export const toFloat = (value: Exact) => Number(value) / Number(ONE);
/** From a value that the engine worked out or that the pointer gives. */
export const fromFloat = (value: number): Exact => BigInt(Math.round(value * 1e6)) * (ONE / 1_000_000n);

/** A dash stands for nothing in many tables. */
export const isEmpty = (text: string) => /^\s*[-–—]?\s*$/.test(text);

export type Numbers = {
  /** One for each text, `null` where there is no number. */
  values: (Exact | null)[];
  /** How the numbers of this list are written, for one more that belongs to them. */
  print: Print;
  /** Do all of them have the same digits after the point? */
  even: boolean;
  /** Texts that are neither a number nor empty. */
  odd: number[];
};

/** Reads the numbers of a list that belong together. `null` when there are none, or when their units differ. */
export function readNumbers(texts: string[]): Numbers | null {
  const point = pointIn(texts);
  const read = texts.map((text) => (isEmpty(text) ? null : readNumber(text, point)));
  const found = read.filter((one) => one !== null);
  if (!found.length) return null;
  const only = (key: "before" | "after") => [...new Set(found.map(({ print }) => print[key].trim()).filter(Boolean))];
  if (only("before").length > 1 || only("after").length > 1) return null;
  const first = (key: "before" | "after") => found.find(({ print }) => print[key])?.print[key] ?? "";
  const decimals = found.map(({ print }) => print.decimals);
  const before = first("before");
  const grouped = found.find(({ print }) => print.group)?.print.group;
  const isLong = found.some(({ value }) => (value < 0n ? -value : value) >= 1000n * ONE);
  const most = Math.max(...decimals);
  return {
    values: read.map((one) => one?.value ?? null),
    print: {
      before, after: first("after"), decimals: most, point,
      // Without a number over 999 nothing tells if they have groups. Money and exact amounts usually do.
      group: grouped ?? (!isLong && (before || most === 2) ? (point === "," ? "." : ",") : ""),
      lakh: found.some(({ print }) => print.lakh) || (/₹|Rs|INR/i.test(before) && !found.some(({ value, print }) => print.group && !print.lakh && (value < 0n ? -value : value) >= 100_000n * ONE)),
      brackets: found.some(({ print }) => print.brackets),
    },
    even: decimals.every((one) => one === most),
    odd: texts.flatMap((text, i) => (read[i] || isEmpty(text) ? [] : [i])),
  };
}
