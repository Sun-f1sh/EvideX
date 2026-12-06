/**
 * Evidence boundaries for regulatory alert matching.
 *
 * Pure functions only. The guiding rule is conservative: an official alert is
 * applied only when its source is traceable, its product scope can be
 * established, and nothing in the submission contradicts it. When relevance
 * cannot be established the caller receives a reason instead of a match.
 */

import { normalizeBatch, normalizeName, similarity } from "./text";

export const ENGINE_VERSION = "evidence-v2";

export type AlertScope = "product" | "batch" | "manufacturer" | "unknown";

export interface AlertEvidence {
  id: number;
  title: string;
  alertType: string;
  medicineName: string;
  batchNumber?: string | null;
  manufacturerName?: string | null;
  authority: string;
  publicationDate?: string | null;
  severity: string;
  verificationLevel: string;
  sourceUrl?: string | null;
  summary?: string | null;
  status: string;
  externalRef?: string | null;
  scope?: string | null;
  retrievedAt?: string | null;
  sourceKey?: string | null;
  sourceKind?: string | null;
  sourceAuthority?: string | null;
  sourceEvidenceCategory?: string | null;
}

export interface AlertSubject {
  name?: string | null;
  batchNumber?: string | null;
  manufacturer?: string | null;
  strength?: string | null;
  dosageForm?: string | null;
  medicine?: {
    name: string;
    brand?: string | null;
    manufacturerName?: string | null;
    strength?: string | null;
    dosageForm?: string | null;
    composition?: string | null;
  } | null;
  /** True only when the reference name itself is established by product identity. */
  referenceEstablished?: boolean;
}

export interface RelevanceResult {
  /** True only when the alert may be reported as evidence for this submission. */
  applied: boolean;
  /** Categorical relevance; never a probability. */
  relevance:
    | "official_batch"
    | "official_product"
    | "official_manufacturer"
    | "internal_review"
    | "demonstration"
    | "unconfirmed"
    | "not_applicable"
    | "unrelated";
  reason: string;
  detail: string;
  productRelation: "exact" | "phrase" | "none";
  relation: "exact" | "phrase" | "none";
  /** Whether the record satisfies the official-source evidence requirements. */
  official: boolean;
}

const CORPORATE_SUFFIXES = new Set([
  "ltd",
  "limited",
  "pvt",
  "private",
  "inc",
  "incorporated",
  "corp",
  "corporation",
  "llc",
  "llp",
  "plc",
  "gmbh",
  "co",
  "company",
  "srl",
  "sa",
  "ag",
  "bv",
  "nv",
  "pty",
]);

/** Company names compare after punctuation and legal suffixes are removed. */
export function companyKey(value: string | null | undefined): string {
  const tokens = normalizeName(value).split(" ").filter(Boolean);
  while (tokens.length > 1 && CORPORATE_SUFFIXES.has(tokens[tokens.length - 1])) tokens.pop();
  return tokens.join(" ");
}

export function companiesAgree(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = companyKey(a);
  const right = companyKey(b);
  if (!left || !right) return false;
  if (left === right) return true;
  const shorter = left.length <= right.length ? left : right;
  const longer = left.length <= right.length ? right : left;
  if (shorter.length >= 6 && boundaryContains(longer, shorter)) return true;
  return similarity(left, right) >= 0.92;
}

/** Whole-word/phrase containment on normalised text. */
export function boundaryContains(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|\\s)${escaped}(\\s|$)`).test(haystack);
}

const GENERIC_PRODUCT_TOKENS = new Set([
  "tablet",
  "tablets",
  "capsule",
  "capsules",
  "syrup",
  "suspension",
  "injection",
  "injectable",
  "solution",
  "powder",
  "cream",
  "ointment",
  "gel",
  "drops",
  "spray",
  "inhaler",
  "patch",
  "suppository",
  "sterile",
  "compounded",
  "preparation",
  "preparations",
  "product",
  "products",
  "pharmacy",
  "pharmaceutical",
  "pharmaceuticals",
  "laboratories",
  "laboratory",
  "labs",
  "health",
  "wellness",
  "medical",
  "medicine",
  "medicines",
  "drug",
  "drugs",
  "vial",
  "vials",
  "bottle",
  "bottles",
  "pack",
  "packs",
  "packet",
  "sachet",
  "strip",
  "strips",
  "oral",
  "rx",
  "only",
  "each",
  "contains",
]);

function isNumericToken(token: string): boolean {
  return /^\d+(?:[./]\d+)?$/.test(token);
}

/** Distinctive words in a product name, excluding dose numbers and dosage words. */
export function significantTokens(value: string | null | undefined): string[] {
  return normalizeName(value)
    .split(" ")
    .filter((token) => token.length >= 4 && !isNumericToken(token) && !GENERIC_PRODUCT_TOKENS.has(token));
}

/**
 * The product portion of a regulatory product description. FDA enforcement
 * records put the product identity first, followed by pack/pharmacy detail.
 */
export function leadingProductName(value: string | null | undefined): string {
  if (!value) return "";
  const first = value.split(/[,;(]/)[0]?.trim() ?? "";
  return first.length ? first : value.trim();
}

/**
 * Establishes whether an alert's product description refers to the submitted or
 * referenced product. `exact` means the normalised product name is identical;
 * `phrase` means a distinctive phrase appears inside the product description.
 */
export function productRelation(
  target: string | null | undefined,
  description: string | null | undefined
): "exact" | "phrase" | "none" {
  const wanted = normalizeName(target);
  const product = normalizeName(description);
  if (!wanted || !product) return "none";

  const leading = normalizeName(leadingProductName(description));
  if (wanted === product || wanted === leading) return "exact";

  if (boundaryContains(product, wanted) || boundaryContains(leading, wanted)) return "phrase";

  const tokens = significantTokens(target);
  if (!tokens.length) return "none";

  // Require every distinctive token to appear as a whole word. This prevents
  // "Pan 40" matching "Pantoprazole 40 mg" and similar false positives.
  const haystack = `${leading} ${product}`;
  if (tokens.every((token) => boundaryContains(haystack, token))) return "phrase";
  return "none";
}

/** Dose tokens such as 650mg or 5ml, used only to detect explicit contradictions. */
export function strengthTokens(value: string | null | undefined): string[] {
  if (!value) return [];
  const output = new Set<string>();
  const pattern = /(\d+(?:[.,]\d+)?)\s*(mg\/ml|mg\/g|mcg|µg|mg|ml|iu|%|g)\b/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(value)) !== null) {
    const unit = match[2].toLowerCase().replace("µg", "mcg").replace(",", ".");
    output.add(`${Number(match[1].replace(",", "."))}${unit}`);
  }
  return [...output];
}

const FORM_FAMILIES: Array<[RegExp, string]> = [
  [/tablet|capsule|caplet/, "solid-oral"],
  [/syrup|suspension|solution|elixir|drops|oral liquid|liquid/, "liquid-oral"],
  [/injection|injectable|infusion|intravenous|vial|ampoule/, "injection"],
  [/cream|ointment|gel|lotion|topical/, "topical"],
  [/inhaler|inhalation|aerosol|nebuli[sz]er/, "inhalation"],
  [/suppositor|rectal|vaginal/, "rectal-vaginal"],
  [/patch|transdermal/, "transdermal"],
  [/powder|granule|sachet/, "powder"],
];

export function formFamily(value: string | null | undefined): string | null {
  if (!value) return null;
  const text = normalizeName(value);
  for (const [pattern, family] of FORM_FAMILIES) {
    if (pattern.test(text)) return family;
  }
  return null;
}

export function alertScopeOf(alert: AlertEvidence): AlertScope {
  const declared = (alert.scope ?? "").toLowerCase();
  if (declared === "product" || declared === "batch" || declared === "manufacturer" || declared === "unknown") return declared;
  if (alert.batchNumber && alert.batchNumber.trim().length) return "batch";
  if (alert.alertType === "manufacturer_notice") return "manufacturer";
  return "product";
}

function isHttpsUrl(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.length > 3;
  } catch {
    return false;
  }
}

function isIsoDate(value: string | null | undefined): boolean {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}/.test(value.trim()));
}

export interface Traceability {
  official: boolean;
  blocking: string[];
  notes: string[];
}

/**
 * Official regulatory evidence must be attributable: a named authority, a
 * retrievable identifier or URL, a publication date and an enforcement record
 * from a source classified as official. Records missing these are reported as
 * untraceable and never generate an official finding.
 */
export function alertTraceability(alert: AlertEvidence): Traceability {
  const blocking: string[] = [];
  const notes: string[] = [];

  if (alert.verificationLevel !== "official_source") blocking.push("record is not marked as official-source");
  if (!alert.authority || /simulated|demonstration|evidex/i.test(alert.authority)) {
    blocking.push("issuing authority is missing or is not a regulatory body");
  }
  if (!alert.externalRef || !alert.externalRef.trim()) blocking.push("no source identifier");
  if (!isHttpsUrl(alert.sourceUrl)) blocking.push("no valid HTTPS source URL");
  if (!isIsoDate(alert.publicationDate)) blocking.push("no publication date");
  if (alert.sourceKind && alert.sourceKind !== "official") blocking.push("linked data source is not classified as official");
  if (alert.sourceEvidenceCategory && alert.sourceEvidenceCategory !== "enforcement") {
    blocking.push("linked source is not an enforcement category");
  }
  if (!alert.retrievedAt) notes.push("retrieval date was not recorded");

  return { official: blocking.length === 0, blocking, notes };
}

export function isDemonstrationAlert(alert: AlertEvidence): boolean {
  return (
    alert.verificationLevel === "simulated" ||
    alert.sourceKind === "simulated" ||
    /simulated|demonstration/i.test(alert.authority) ||
    /simulated/i.test(alert.title)
  );
}

interface RelevanceContext {
  relation: "exact" | "phrase" | "none";
  scope: AlertScope;
  submittedBatch: string | null;
  submittedManufacturer: string | null;
  submittedStrength: string | null;
  submittedForm: string | null;
  official: boolean;
  traceability: Traceability;
}

function doseContradiction(alert: AlertEvidence, context: RelevanceContext): boolean {
  const alertDoses = strengthTokens(`${alert.medicineName} ${alert.title}`);
  const submittedDoses = strengthTokens(context.submittedStrength);
  if (!alertDoses.length || !submittedDoses.length) return false;
  return !submittedDoses.some((dose) => alertDoses.includes(dose));
}

function formContradiction(alert: AlertEvidence, context: RelevanceContext): boolean {
  const alertForm = formFamily(`${alert.medicineName} ${alert.title}`);
  const submittedForm = formFamily(context.submittedForm);
  if (!alertForm || !submittedForm) return false;
  return alertForm !== submittedForm;
}

/**
 * Decides whether one alert record is applicable to one submission.
 * Reasons are stable identifiers so the UI can explain non-application.
 */
export function assessAlertRelevance(alert: AlertEvidence, subject: AlertSubject): RelevanceResult {
  const description = alert.medicineName;
  // A candidate selected by a weak score must never establish product identity
  // for an alert. Only a name-established reference may contribute its name;
  // submitted fields remain the sole source for batch, strength and form.
  const referenceName = subject.referenceEstablished ? subject.medicine?.name ?? null : null;
  const submittedName = subject.name ?? null;

  // Establish product identity first. A batch match alone never makes an alert
  // relevant to a different product.
  const referenceRelation = productRelation(referenceName, description);
  const submittedRelation = productRelation(submittedName, description);
  const relation = referenceRelation === "exact" || submittedRelation === "exact" ? "exact" : referenceRelation === "phrase" || submittedRelation === "phrase" ? "phrase" : "none";

  if (relation === "none") {
    return {
      applied: false,
      relevance: "unrelated",
      reason: "unrelated_product",
      detail: "The alert's product description does not refer to the submitted or matched product.",
      productRelation: "none",
      relation: "none",
      official: false,
    };
  }

  if (isDemonstrationAlert(alert)) {
    return {
      applied: false,
      relevance: "demonstration",
      reason: "simulated_record",
      detail: "This is a simulated demonstration record. It is shown for illustration only and is never regulatory evidence.",
      productRelation: relation,
      relation,
      official: false,
    };
  }

  const traceability = alertTraceability(alert);
  const context: RelevanceContext = {
    relation,
    scope: alertScopeOf(alert),
    submittedBatch: subject.batchNumber?.trim() || null,
    submittedManufacturer: subject.manufacturer?.trim() || null,
    submittedStrength: subject.strength ?? null,
    submittedForm: subject.dosageForm ?? null,
    official: traceability.official,
    traceability,
  };

  if (alert.verificationLevel === "admin_entered") {
    // Internal review records are labelled as administrator-entered and can
    // never be presented as official regulatory evidence.
    if (context.scope === "batch") {
      if (!context.submittedBatch) {
        return notApplied("batch_not_supplied", "This administrator-entered notice is batch-specific but no batch number was supplied.", relation);
      }
      if (normalizeBatch(alert.batchNumber) !== normalizeBatch(context.submittedBatch)) {
        return notApplied("batch_mismatch", "The batch in this administrator-entered notice differs from the submitted batch.", relation);
      }
    }
    return {
      applied: true,
      relevance: "internal_review",
      reason: "admin_entered_review",
      detail: "Administrator-entered review record. It is not official regulatory evidence.",
      productRelation: relation,
      relation,
      official: false,
    };
  }

  if (!traceability.official) {
    return {
      applied: false,
      relevance: "unconfirmed",
      reason: "untraceable_source",
      detail: `This record cannot be treated as official evidence: ${traceability.blocking.join("; ")}.`,
      productRelation: relation,
      relation,
      official: false,
    };
  }

  // Only an explicitly submitted firm can contradict a product/batch notice.
  // FDA records name the recalling firm, which is not necessarily the label
  // manufacturer; for manufacturer-wide notices the reference firm is relevant.
  const manufacturerToCheck = context.submittedManufacturer;
  const manufacturerAgrees = Boolean(alert.manufacturerName && manufacturerToCheck && companiesAgree(alert.manufacturerName, manufacturerToCheck));
  const manufacturerConflicts = Boolean(alert.manufacturerName && manufacturerToCheck && !companiesAgree(alert.manufacturerName, manufacturerToCheck));

  if (manufacturerConflicts) {
    return {
      applied: false,
      relevance: "unconfirmed",
      reason: "different_manufacturer",
      detail: `The alert names "${alert.manufacturerName}", which differs from the submitted or reference manufacturer "${manufacturerToCheck}". It was not applied; confirm whether the firm is the manufacturer, distributor or recalling party.`,
      productRelation: relation,
      relation,
      official: true,
    };
  }

  if (doseContradiction(alert, context) || formContradiction(alert, context)) {
    return {
      applied: false,
      relevance: "unconfirmed",
      reason: "strength_or_form_mismatch",
      detail: "The alert names a different strength or dosage form from the submitted product, so it was not applied.",
      productRelation: relation,
      relation,
      official: true,
    };
  }

  if (context.scope === "batch") {
    if (!context.submittedBatch) {
      return {
        applied: false,
        relevance: "unconfirmed",
        reason: "batch_not_supplied",
        detail: `An official batch-specific notice names batch ${alert.batchNumber}. No batch was supplied, so it could not be applied.`,
        productRelation: relation,
        relation,
        official: true,
      };
    }
    if (normalizeBatch(alert.batchNumber) !== normalizeBatch(context.submittedBatch)) {
      return {
        applied: false,
        relevance: "unconfirmed",
        reason: "batch_mismatch",
        detail: `The official notice covers batch ${alert.batchNumber}; the submitted batch is ${context.submittedBatch}. It was not applied.`,
        productRelation: relation,
        relation,
        official: true,
      };
    }
    return {
      applied: true,
      relevance: "official_batch",
      reason: "batch_match",
      detail: `Official batch-specific notice for ${alert.batchNumber}.`,
      productRelation: relation,
      relation,
      official: true,
    };
  }

  if (context.scope === "manufacturer") {
    if (!manufacturerAgrees) {
      return {
        applied: false,
        relevance: "unconfirmed",
        reason: "manufacturer_not_supplied",
        detail: "This official notice is manufacturer-wide and the manufacturer could not be confirmed.",
        productRelation: relation,
        relation,
        official: true,
      };
    }
    return {
      applied: true,
      relevance: "official_manufacturer",
      reason: "manufacturer_match",
      detail: "Official manufacturer-wide notice matched on the firm name.",
      productRelation: relation,
      relation,
      official: true,
    };
  }

  if (context.scope === "unknown") {
    if (relation !== "exact") {
      return {
        applied: false,
        relevance: "unconfirmed",
        reason: "scope_unknown",
        detail:
          "The record does not state whether it covers a batch, the product or the manufacturer, and the product name is only a partial match. It was not applied.",
        productRelation: relation,
        relation,
        official: true,
      };
    }
    return {
      applied: true,
      relevance: "official_product",
      reason: "product_exact_scope_unknown",
      detail: "Official record with an exact product-name match; the source does not state a narrower batch scope.",
      productRelation: relation,
      relation,
      official: true,
    };
  }

  if (relation === "exact") {
    return {
      applied: true,
      relevance: "official_product",
      reason: "product_match",
      detail: "Official product-wide notice; the product name matches exactly.",
      productRelation: relation,
      relation,
      official: true,
    };
  }

  // A phrase-level match needs at least one independent corroborating field.
  const corroborated = manufacturerAgrees || normalizeBatch(alert.batchNumber) === normalizeBatch(context.submittedBatch);
  if (!corroborated) {
    return {
      applied: false,
      relevance: "unconfirmed",
      reason: "unconfirmed_product_match",
      detail:
        "The product name appears in this official notice, but no batch or manufacturer information corroborates that it concerns the submitted product.",
      productRelation: relation,
      relation,
      official: true,
    };
  }

  return {
    applied: true,
    relevance: "official_product",
    reason: "product_and_corroboration",
    detail: "Official product-wide notice; the product name and a corroborating identifier match.",
    productRelation: relation,
    relation,
    official: true,
  };
}

function notApplied(reason: string, detail: string, relation: "exact" | "phrase"): RelevanceResult {
  return {
    applied: false,
    relevance: "unconfirmed",
    reason,
    detail,
    productRelation: relation,
    relation,
    official: false,
  };
}
