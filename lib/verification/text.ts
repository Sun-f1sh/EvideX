/**
 * Text normalisation and similarity primitives used by the verification engine.
 * Pure functions only — safe to import from tests and from the server runtime.
 */

const PUNCT = /[^a-z0-9]+/g;

export function normalizeSpace(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

/** Canonical medicine/manufacturer key: lowercase alphanumerics, spaces collapsed. */
export function normalizeName(input: string | null | undefined): string {
  if (!input) return "";
  return normalizeSpace(
    input
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(PUNCT, " ")
  );
}

/** Batch keys keep only alphanumerics so "L-60645" and "L60645" compare equal. */
export function normalizeBatch(input: string | null | undefined): string {
  if (!input) return "";
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function normalizeLicence(input: string | null | undefined): string {
  if (!input) return "";
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function bigrams(value: string): Map<string, number> {
  const map = new Map<string, number>();
  for (let i = 0; i < value.length - 1; i += 1) {
    const gram = value.slice(i, i + 2);
    map.set(gram, (map.get(gram) ?? 0) + 1);
  }
  return map;
}

/** Sørensen–Dice coefficient over character bigrams. */
export function diceCoefficient(a: string, b: string): number {
  if (!a && !b) return 1;
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return a === b ? 1 : 0;
  const left = bigrams(a);
  const right = bigrams(b);
  let intersection = 0;
  for (const [gram, count] of left) {
    const other = right.get(gram);
    if (other) intersection += Math.min(count, other);
  }
  const total = a.length - 1 + (b.length - 1);
  return (2 * intersection) / total;
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = new Array<number>(b.length + 1);
  let current = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) previous[j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    current[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + cost);
    }
    [previous, current] = [current, previous];
  }
  return previous[b.length];
}

/** Combined similarity: the stronger of edit-distance and bigram overlap, with containment boost. */
export function similarity(a: string, b: string): number {
  const left = normalizeName(a);
  const right = normalizeName(b);
  if (!left || !right) return 0;
  if (left === right) return 1;
  const lev = 1 - levenshtein(left, right) / Math.max(left.length, right.length);
  const dice = diceCoefficient(left, right);
  let score = Math.max(lev, dice);
  if (left.length >= 4 && right.length >= 4 && (left.includes(right) || right.includes(left))) {
    score = Math.max(score, 0.9);
  }
  return Math.max(0, Math.min(1, score));
}

/** Medicine names can carry strength/suffix noise; compare the leading brand token too. */
export function nameSimilarity(a: string, b: string): number {
  const whole = similarity(a, b);
  const leftTokens = normalizeName(a).split(" ").filter(Boolean);
  const rightTokens = normalizeName(b).split(" ").filter(Boolean);
  if (!leftTokens.length || !rightTokens.length) return whole;
  let tokenScore = 0;
  for (const token of leftTokens) {
    if (token.length < 3) continue;
    for (const other of rightTokens) {
      if (other.length < 3) continue;
      tokenScore = Math.max(tokenScore, similarity(token, other));
    }
  }
  return Math.max(whole, tokenScore * 0.95);
}

export function batchSimilarity(a: string | null | undefined, b: string | null | undefined): number {
  const left = normalizeBatch(a);
  const right = normalizeBatch(b);
  if (!left || !right) return 0;
  if (left === right) return 1;
  const base = similarity(left, right);
  // A single-character difference in a short batch string is a plausible
  // transcription or OCR error. It is reported as a near-match (never an exact
  // match) so a human checks the printed string.
  if (left.length >= 5 && right.length >= 5 && Math.abs(left.length - right.length) <= 1 && levenshtein(left, right) <= 1) {
    return Math.max(base, 0.9);
  }
  return base;
}

/** Composition strings are order-insensitive sets of ingredients. */
export function compositionSimilarity(a: string | null | undefined, b: string | null | undefined): number {
  if (!a || !b) return 0;
  const split = (value: string) =>
    value
      .toLowerCase()
      .split(/[,+;\n]|\band\b/)
      .map((part) => normalizeName(part).replace(/\b\d+(\.\d+)?\s*(mg|mcg|g|ml|iu|%)\b/g, "").trim())
      .filter(Boolean);
  const left = split(a);
  const right = split(b);
  if (!left.length || !right.length) return similarity(a, b);
  let matched = 0;
  for (const ingredient of left) {
    const best = Math.max(...right.map((other) => similarity(ingredient, other)));
    matched += best;
  }
  return matched / Math.max(left.length, right.length);
}

export interface ParsedDate {
  iso: string;
  precision: "day" | "month" | "year";
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function iso(year: number, month: number, day: number): string {
  const fullYear = year < 100 ? (year > 60 ? 1900 + year : 2000 + year) : year;
  return `${fullYear}-${pad(month)}-${pad(day)}`;
}

/** Parse the date shapes printed on medicine packaging. Returns null when ambiguous. */
export function parseDate(input: string | null | undefined): ParsedDate | null {
  if (!input) return null;
  const value = input.trim();
  if (!value) return null;

  let match = value.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (match) {
    const [m, d] = [Number(match[2]), Number(match[3])];
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return { iso: iso(Number(match[1]), m, d), precision: "day" };
  }

  match = value.match(/^(\d{4})[-/.](\d{1,2})$/);
  if (match) {
    const m = Number(match[2]);
    if (m >= 1 && m <= 12) return { iso: iso(Number(match[1]), m, 1), precision: "month" };
  }

  match = value.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (match) {
    const first = Number(match[1]);
    const second = Number(match[2]);
    const year = Number(match[3]);
    // Day-first is the packaging convention in the reference markets; fall back to
    // month-first when the second component cannot be a month.
    if (first >= 1 && first <= 31 && second >= 1 && second <= 12) {
      return { iso: iso(year, second, first), precision: "day" };
    }
    if (first >= 1 && first <= 12 && second >= 1 && second <= 31) {
      return { iso: iso(year, first, second), precision: "day" };
    }
  }

  match = value.match(/^(\d{1,2})[-/.](\d{2,4})$/);
  if (match) {
    const month = Number(match[1]);
    if (month >= 1 && month <= 12) return { iso: iso(Number(match[2]), month, 1), precision: "month" };
  }

  match = value.match(/^([A-Za-z]{3,9})[\s\-/.]?(\d{2,4})$/);
  if (match) {
    const month = MONTHS[match[1].slice(0, 4).toLowerCase()] ?? MONTHS[match[1].slice(0, 3).toLowerCase()];
    if (month) return { iso: iso(Number(match[2]), month, 1), precision: "month" };
  }

  match = value.match(/^(\d{2,4})[\s\-/.]([A-Za-z]{3,9})$/);
  if (match) {
    const month = MONTHS[match[2].slice(0, 3).toLowerCase()];
    if (month) return { iso: iso(Number(match[1]), month, 1), precision: "month" };
  }

  return null;
}

export function lastDayOfMonth(isoDate: string): string {
  const [year, month] = isoDate.split("-").map(Number);
  const day = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function todayIso(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function isPast(isoDate: string, now: Date = new Date()): boolean {
  return isoDate < todayIso(now);
}

/** Whole days between two ISO dates. */
export function daysBetween(a: string, b: string): number {
  const left = Date.parse(`${a}T00:00:00Z`);
  const right = Date.parse(`${b}T00:00:00Z`);
  return Math.round((right - left) / 86_400_000);
}

export function titleCase(input: string): string {
  return input
    .toLowerCase()
    .split(/\s+/)
    .map((word) => (word ? word[0].toUpperCase() + word.slice(1) : word))
    .join(" ");
}
