/**
 * Server-side field extraction from OCR text. The image never leaves the device:
 * OCR runs in the browser (tesseract.js WASM) and only recognised text is submitted.
 * This parser is the authoritative extraction step; client hints are advisory.
 */
import { normalizeSpace, parseDate } from "../verification/text";

export interface OcrFields {
  name?: string;
  brand?: string;
  composition?: string;
  strength?: string;
  dosageForm?: string;
  manufacturer?: string;
  batchNumber?: string;
  manufacturedOn?: string;
  expiresOn?: string;
  licenceNumber?: string;
  barcode?: string;
}

export const OCR_FIELD_KEYS = [
  "name",
  "brand",
  "composition",
  "strength",
  "dosageForm",
  "manufacturer",
  "batchNumber",
  "manufacturedOn",
  "expiresOn",
  "licenceNumber",
  "barcode",
] as const;

export type OcrFieldKey = (typeof OCR_FIELD_KEYS)[number];

export interface ParseResult {
  fields: OcrFields;
  confidence: Record<OcrFieldKey, number>;
  warnings: string[];
}

const FORM_WORDS: Array<[RegExp, string]> = [
  [/\b(film[-\s]?coated tablet|tablets?|tabs?)\b/i, "Tablet"],
  [/\b(capsules?|caps?)\b/i, "Capsule"],
  [/\b(syrup|suspension|elixir|oral liquid|solution for oral use)\b/i, "Oral liquid"],
  [/\b(injection|infusion|vial|ampoule|powder for injection)\b/i, "Injection"],
  [/\b(ointment|cream|gel|topical)\b/i, "Topical"],
  [/\b(drops?|eye drops|ear drops)\b/i, "Drops"],
  [/\b(inhaler|rotacaps|respules?)\b/i, "Inhalation"],
  [/\b(gargle|mouthwash|mouth wash)\b/i, "Gargle / mouthwash"],
  [/\b(sachet|granules|powder)\b/i, "Powder / sachet"],
];

const GENERIC_LINES = /(composition|each (film[-\s]?coated )?(tablet|capsule|5 ?ml|ml)|dosage|dose|direction|store|keep out|warning|manufactured|marketed|batch|lot|exp|mfg|mfd|lic|mrp|price|for external|schedule h|prescription|read|leaflet|pack|net (content|qty)|best before|use before)/i;

function lines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => normalizeSpace(line))
    .filter((line) => line.length > 1);
}

function capture(pattern: RegExp, value: string): string | null {
  const match = value.match(pattern);
  if (!match) return null;
  const candidate = normalizeSpace(match[1] ?? "");
  return candidate.length ? candidate : null;
}

function dateValue(raw: string | null): string | null {
  if (!raw) return null;
  const parsed = parseDate(raw);
  return parsed ? parsed.iso : null;
}

function guessName(textLines: string[]): string | null {
  const candidates = textLines
    .slice(0, 12)
    .map((line) => line.replace(/[|_]+/g, " ").trim())
    .filter((line) => line.length >= 3 && line.length <= 48)
    .filter((line) => /^[A-Za-z][A-Za-z0-9\s\-+./()%]*$/.test(line))
    .filter((line) => !GENERIC_LINES.test(line))
    .filter((line) => !/^\d+$/.test(line));
  if (!candidates.length) return null;
  // Prefer a line that carries a brand-like capitalised word and no long ingredient list.
  const scored = candidates
    .map((line) => {
      let score = 0;
      if (/^[A-Z][A-Za-z0-9-]+(\s+\d+)?$/.test(line)) score += 3;
      if (line.split(" ").length <= 4) score += 2;
      if (/\b(mg|mcg|ml|%)\b/i.test(line)) score += 1;
      if (/[+]/.test(line)) score -= 2;
      return { line, score };
    })
    .sort((a, b) => b.score - a.score);
  return scored[0].line;
}

export function parseOcrText(rawText: string, baseConfidence = 70): ParseResult {
  const text = rawText ?? "";
  const textLines = lines(text);
  const flat = normalizeSpace(text);
  const fields: OcrFields = {};
  const confidence: Record<OcrFieldKey, number> = {} as Record<OcrFieldKey, number>;
  const warnings: string[] = [];
  const base = Math.max(0, Math.min(100, Math.round(baseConfidence)));

  const batch = capture(
    /\b(?:batch|b\.?|lot)(?:\s*(?:no\.?|number|#))?\s*[:#.\-]?\s*([A-Z0-9][A-Z0-9\-\/]{2,})/i,
    flat
  );
  if (batch) {
    fields.batchNumber = batch.toUpperCase();
    confidence.batchNumber = Math.min(97, base + 12);
  }

  const mfg = capture(
    /\b(?:mfg|mfd|manufactured(?:\s*on)?|man(?:\.|\s)?date|date\s*of\s*manufacture)\s*(?:date)?\s*[:.\-]?\s*([0-9]{1,2}[\/\-\.][0-9]{1,2}[\/\-\.][0-9]{2,4}|[0-9]{1,2}[\/\-\.][0-9]{4}|[0-9]{4}[\-\/][0-9]{1,2}(?:[\-\/][0-9]{1,2})?|[A-Za-z]{3,9}[\s\-\/]?[0-9]{2,4})/i,
    flat
  );
  const mfgIso = dateValue(mfg);
  if (mfgIso) {
    fields.manufacturedOn = mfgIso;
    confidence.manufacturedOn = Math.min(95, base + 8);
  }

  const exp = capture(
    /\b(?:exp(?:iry)?|expires?|use\s*before|best\s*before)\s*(?:date)?\s*[:.\-]?\s*([0-9]{1,2}[\/\-\.][0-9]{1,2}[\/\-\.][0-9]{2,4}|[0-9]{1,2}[\/\-\.][0-9]{4}|[0-9]{4}[\-\/][0-9]{1,2}(?:[\-\/][0-9]{1,2})?|[A-Za-z]{3,9}[\s\-\/]?[0-9]{2,4})/i,
    flat
  );
  const expIso = dateValue(exp);
  if (expIso) {
    fields.expiresOn = expIso;
    confidence.expiresOn = Math.min(95, base + 8);
  }

  const strength = capture(
    /\b(\d+(?:\.\d+)?\s?(?:mg|mcg|g|ml|iu|%)(?:\s*\/\s*\d+(?:\.\d+)?\s?ml)?)(?:\s*\+\s*\d+(?:\.\d+)?\s?(?:mg|mcg|g|ml|iu|%))?/i,
    flat
  );
  if (strength) {
    fields.strength = strength;
    confidence.strength = Math.min(96, base + 10);
  }

  const twoPartStrength = flat.match(
    /\b(\d+(?:\.\d+)?\s?(?:mg|mcg|g|ml|iu))\s*\+\s*(\d+(?:\.\d+)?\s?(?:mg|mcg|g|ml|iu))\b/i
  );
  if (twoPartStrength) {
    fields.strength = `${twoPartStrength[1]} + ${twoPartStrength[2]}`;
    confidence.strength = Math.min(96, base + 10);
  }

  const licence = capture(
    /\b(?:lic(?:ence|ense)?\.?\s*(?:no\.?)?|mfg\.?\s*lic\.?\s*no\.?|licence\s*number)\s*[:#.\-]?\s*([A-Z0-9][A-Z0-9\-\/]{4,})/i,
    flat
  );
  if (licence) {
    fields.licenceNumber = licence.toUpperCase();
    confidence.licenceNumber = Math.min(94, base + 6);
  }

  const manufacturerLine = textLines.find(
    (line) =>
      /\b(pvt\.?|private|ltd\.?|limited|pharmaceuticals?|pharma|laboratories|labs?|healthcare|industries|inc\.?|gmbh|corporation|biotech)\b/i.test(line) &&
      !/manufactured by|marketed by|for\b/i.test(line.slice(0, 3))
  );
  if (manufacturerLine) {
    const cleaned = manufacturerLine
      .replace(/^(manufactured|marketed)\s+by\s*[:.\-]?\s*/i, "")
      .replace(/\s{2,}/g, " ")
      .trim();
    if (cleaned.length >= 3 && cleaned.length <= 90) {
      fields.manufacturer = cleaned;
      confidence.manufacturer = Math.min(92, base + 4);
    }
  }

  const formEntry = FORM_WORDS.find(([pattern]) => pattern.test(flat));
  if (formEntry) {
    fields.dosageForm = formEntry[1];
    confidence.dosageForm = Math.min(90, base + 2);
  }

  const compositionLine =
    textLines.find((line) => /^(composition|each\b.*(contains|tablet|capsule|ml))/i.test(line)) ??
    textLines.find((line) => /[+]\s*\S*(mg|mcg|ml)/i.test(line));
  if (compositionLine) {
    const cleaned = compositionLine
      .replace(/^composition\s*[:.\-]?\s*/i, "")
      .replace(/^each\s+(film[-\s]?coated\s+)?(tablet|capsule)\s*(contains)?\s*[:.\-]?\s*/i, "")
      .trim();
    if (cleaned.length >= 3 && cleaned.length <= 240) {
      fields.composition = cleaned;
      confidence.composition = Math.min(88, base - 2);
    }
  }

  const barcode = capture(/\b(?:barcode|bar\s*code|gtin|ean)\s*[:#.\-]?\s*([0-9]{8,14})\b/i, flat) ?? capture(/\b([0-9]{13})\b/, flat);
  if (barcode) {
    fields.barcode = barcode;
    confidence.barcode = Math.min(95, base + 5);
  }

  const name = guessName(textLines);
  if (name) {
    fields.name = name;
    fields.brand = name.split(" ")[0];
    confidence.name = Math.max(35, Math.min(90, base - 6));
    confidence.brand = Math.max(30, Math.min(88, base - 10));
  }

  if (!fields.name) warnings.push("Medicine name could not be isolated from the scan. Enter it manually.");
  if (!fields.batchNumber) warnings.push("Batch number was not recognised.");
  if (!fields.expiresOn) warnings.push("Expiry date was not recognised.");
  if (base < 60) warnings.push("Overall OCR confidence is low. Re-scan the pack in better light, squarely framed.");

  for (const key of OCR_FIELD_KEYS) {
    if (!(key in confidence)) confidence[key] = 0;
  }

  // OCR output is evidence, never verified data. Values below the threshold are flagged.
  for (const key of OCR_FIELD_KEYS) {
    if (fields[key] && confidence[key] > 0 && confidence[key] < 60) {
      warnings.push(`Low confidence on ${key}; confirm the value against the pack.`);
    }
  }

  return { fields, confidence, warnings };
}
