import type { Classification } from "../format";
import {
  ENGINE_VERSION,
  alertScopeOf,
  alertTraceability,
  assessAlertRelevance,
  companiesAgree,
  companyKey,
  formFamily,
  isDemonstrationAlert,
  leadingProductName,
  productRelation,
  strengthTokens,
  type AlertEvidence,
  type RelevanceResult,
} from "./evidence";
import {
  batchSimilarity,
  compositionSimilarity,
  daysBetween,
  isPast,
  lastDayOfMonth,
  nameSimilarity,
  normalizeBatch,
  normalizeLicence,
  normalizeName,
  parseDate,
  similarity,
  todayIso,
} from "./text";

export interface EngineBatch {
  id: number;
  batchNumber: string;
  manufacturedOn?: string | null;
  expiresOn?: string | null;
  status?: string;
}

export interface EngineMedicine {
  id: number;
  name: string;
  brand?: string | null;
  composition?: string | null;
  strength?: string | null;
  dosageForm?: string | null;
  manufacturerName?: string | null;
  licenceNumber?: string | null;
  recordType: "official" | "licensed" | "simulated" | "user_submitted";
  sourceName?: string | null;
  sourceUrl?: string | null;
  sourceReference?: string | null;
  sourceKind?: string | null;
  sourceEvidenceCategory?: string | null;
  retrievedAt?: string | null;
  updatedAt?: string | null;
  batches: EngineBatch[];
}

export interface EngineAlert extends AlertEvidence {
  medicineId?: number | null;
}

export interface EvidenceSourceInfo {
  key: string;
  name: string;
  kind: string;
  authority: string;
  evidenceCategory: string;
  enabled: boolean;
  coverageNote: string | null;
  docsUrl: string | null;
  retrievedAt: string | null;
}

export interface VerificationInput {
  name?: string;
  brand?: string;
  batchNumber?: string;
  manufacturer?: string;
  manufacturedOn?: string;
  expiresOn?: string;
  licenceNumber?: string;
  composition?: string;
  strength?: string;
  dosageForm?: string;
}

export interface Thresholds {
  nameMatchThreshold: number;
  candidateThreshold: number;
  batchFuzzyThreshold: number;
  manufacturerConflictThreshold: number;
  compositionConflictThreshold: number;
  treatExpiredAsConcern: boolean;
}

export const DEFAULT_THRESHOLDS: Thresholds = {
  nameMatchThreshold: 0.55,
  candidateThreshold: 0.45,
  batchFuzzyThreshold: 0.85,
  manufacturerConflictThreshold: 0.55,
  compositionConflictThreshold: 0.5,
  treatExpiredAsConcern: true,
};

export type FieldStatus = "match" | "partial" | "conflict" | "missing" | "not_provided" | "unknown";
export type FindingSeverity = "info" | "notice" | "warning" | "critical";

export type EvidenceLevel =
  | "official"
  | "strong"
  | "partial"
  | "demonstration"
  | "none"
  | "insufficient"
  | "legacy";

export interface FieldFinding {
  field: string;
  label: string;
  submitted: string | null;
  matched: string | null;
  status: FieldStatus;
  severity: FindingSeverity;
  explanation: string;
  source: string | null;
}

export interface EvidenceSource {
  name: string;
  kind: "official" | "licensed" | "simulated" | "internal" | "user_submitted";
  url: string | null;
  reference: string | null;
  retrievedAt: string | null;
  note: string | null;
}

export interface AlertReview {
  alertId: number;
  title: string;
  authority: string;
  publicationDate: string | null;
  scope: string;
  official: boolean;
  applied: boolean;
  reason: string;
  detail: string;
  sourceUrl: string | null;
  externalRef: string | null;
}

export interface VerificationContext {
  sources?: EvidenceSourceInfo[];
  now?: string;
}

export interface VerificationResult {
  classification: Classification;
  /** Categorical evidence strength; not a probability of authenticity. */
  evidenceLevel: EvidenceLevel;
  engineVersion: string;
  summary: string;
  limitations: string;
  findings: FieldFinding[];
  sources: EvidenceSource[];
  /** Alerts that were applied as evidence (official and administrator-entered). */
  alerts: EngineAlert[];
  /** Alerts reviewed but not applied, with the reason, for transparency. */
  alertReviews: AlertReview[];
  /** Simulated alerts are demonstrations only and never affect classification. */
  demonstrationAlerts: EngineAlert[];
  missingInformation: string[];
  uncertainty: string[];
  nextSteps: string[];
  matchedMedicineId: number | null;
  matchedBatchId: number | null;
  matchedName: string | null;
  matchedRecordType: string | null;
  candidateCount: number;
  expired: boolean;
}

const LABELS: Record<string, string> = {
  name: "Medicine name",
  brand: "Brand",
  composition: "Composition",
  strength: "Strength",
  dosageForm: "Dosage form",
  manufacturer: "Manufacturer",
  batchNumber: "Batch number",
  manufacturedOn: "Manufacturing date",
  expiresOn: "Expiry date",
  licenceNumber: "Licence number",
};

function clean(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

function effectiveExpiry(input: VerificationInput): string | null {
  if (!input.expiresOn) return null;
  const parsed = parseDate(input.expiresOn);
  if (!parsed) return null;
  return parsed.precision === "month" ? lastDayOfMonth(parsed.iso) : parsed.iso;
}

function effectiveDate(value: string | null | undefined): string | null {
  if (!value) return null;
  return parseDate(value)?.iso ?? null;
}

interface Candidate {
  medicine: EngineMedicine;
  rank: number;
  nameScore: number;
  wholeScore: number;
  brandScore: number;
  exactName: boolean;
  phraseIdentity: boolean;
  identityEstablished: boolean;
  batchScore: number;
  batch: EngineBatch | null;
  manufacturerScore: number;
  compositionScore: number;
  strengthScore: number;
  formScore: number;
  licenceScore: number;
}

function buildCandidate(medicine: EngineMedicine, input: VerificationInput): Candidate {
  const nameScore = input.name ? nameSimilarity(input.name, medicine.name) : 0;
  const wholeScore = input.name ? similarity(input.name, medicine.name) : 0;
  // Brand and manufacturer are identities, not bags of words. Whole-string
  // comparison prevents a shared token such as "formula" from admitting an
  // unrelated product through its brand field.
  const brandScore = input.name && medicine.brand ? similarity(input.name, medicine.brand) : 0;
  const manufacturerScore = input.manufacturer ? similarity(input.manufacturer, medicine.manufacturerName ?? "") : 0;
  const compositionScore = input.composition ? compositionSimilarity(input.composition, medicine.composition ?? "") : 0;
  const strengthScore = input.strength ? similarity(input.strength, medicine.strength ?? "") : 0;
  const formScore = input.dosageForm ? similarity(input.dosageForm, medicine.dosageForm ?? "") : 0;
  const licenceScore = input.licenceNumber
    ? similarity(normalizeLicence(input.licenceNumber), normalizeLicence(medicine.licenceNumber ?? ""))
    : 0;

  let bestBatch: EngineBatch | null = null;
  let batchScore = 0;
  if (input.batchNumber) {
    for (const batch of medicine.batches) {
      const score = batchSimilarity(input.batchNumber, batch.batchNumber);
      if (score > batchScore) {
        batchScore = score;
        bestBatch = batch;
      }
    }
  }

  const normalize = normalizeName(input.name ?? "");
  const exactName = Boolean(
    normalize &&
      (normalize === normalizeName(medicine.name) ||
        (medicine.brand ? normalize === normalizeName(medicine.brand) : false))
  );

  // Identity must come from the product name as a phrase, not from a single
  // shared generic token in a long description. Reverse containment is limited
  // to the leading product phrase so an ingredient mentioned later in a long
  // description cannot identify an unrelated reference product.
  const leading = normalizeName(leadingProductName(input.name));
  const medicineName = normalizeName(medicine.name);
  const brandName = normalizeName(medicine.brand);
  const leadingIdentity = Boolean(
    leading &&
      ((medicineName && (leading === medicineName || leading.startsWith(`${medicineName} `))) ||
        (brandName && (leading === brandName || leading.startsWith(`${brandName} `))))
  );
  const phraseIdentity = Boolean(
    input.name && (productRelation(input.name, medicine.name) !== "none" || leadingIdentity)
  );
  const identityEstablished = Boolean(
    exactName ||
      phraseIdentity ||
      brandScore >= 0.92 ||
      (batchScore === 1 && manufacturerScore >= 0.9 && (!input.name || nameScore >= 0.5))
  );

  // Internal ordering only. This rank is never surfaced as a confidence score.
  const rank =
    Math.max(wholeScore, phraseIdentity ? 0.9 : 0, brandScore * 0.98) * 100 +
    batchScore * 15 +
    (medicine.manufacturerName && input.manufacturer && companiesAgree(input.manufacturer, medicine.manufacturerName) ? 8 : 0) +
    compositionScore * 4 +
    licenceScore * 2;

  return {
    medicine,
    rank,
    nameScore,
    wholeScore,
    brandScore,
    exactName,
    phraseIdentity,
    identityEstablished,
    batchScore,
    batch: bestBatch,
    manufacturerScore,
    compositionScore,
    strengthScore,
    formScore,
    licenceScore,
  };
}

function eligible(candidate: Candidate, input: VerificationInput, thresholds: Thresholds): boolean {
  if (input.name) {
    if (candidate.exactName || candidate.phraseIdentity || candidate.brandScore >= 0.92) {
      return true;
    }
    // A batch may identify a product only when the manufacturer also agrees and
    // the name is not clearly different.
    return candidate.batchScore === 1 && candidate.manufacturerScore >= 0.9 && candidate.nameScore >= 0.5;
  }
  if (input.batchNumber) return candidate.batchScore === 1 && candidate.manufacturerScore >= 0.9;
  return false;
}

function distinctIdentities(candidates: Candidate[]): number {
  return new Set(candidates.map((candidate) => `${normalizeName(candidate.medicine.name)}|${companyKey(candidate.medicine.manufacturerName)}`)).size;
}

function pushFinding(findings: FieldFinding[], finding: FieldFinding): void {
  findings.push(finding);
}

function strengthComparison(submitted: string, reference: string): { status: FieldStatus; explanation: string } {
  const left = strengthTokens(submitted);
  const right = strengthTokens(reference);
  if (left.length && right.length) {
    const overlap = left.filter((token) => right.includes(token));
    if (overlap.length === left.length && overlap.length === right.length) {
      return { status: "match", explanation: "Declared strength matches the reference strength." };
    }
    if (overlap.length) {
      return { status: "partial", explanation: "Declared strength only partly matches the reference strength." };
    }
    return {
      status: "conflict",
      explanation: `Declared strength (${submitted}) differs from the reference strength (${reference}). Strength is part of product identity and merits manual verification; it is not a regulatory recall.`,
    };
  }
  const score = similarity(submitted, reference);
  if (score >= 0.85) return { status: "match", explanation: "Declared strength text is consistent with the reference." };
  if (score >= 0.6) return { status: "partial", explanation: "Declared strength text only partly matches the reference." };
  return {
    status: "conflict",
    explanation: `Declared strength "${submitted}" differs from the reference "${reference}". Verify the pack before drawing conclusions.`,
  };
}

function compareFields(
  input: VerificationInput,
  medicine: EngineMedicine | null,
  candidate: Candidate | null,
  thresholds: Thresholds,
  sourceLabel: string | null
): FieldFinding[] {
  const findings: FieldFinding[] = [];
  const expiry = effectiveExpiry(input);
  const expired = Boolean(expiry && isPast(expiry));

  for (const field of Object.keys(LABELS) as Array<keyof VerificationInput>) {
    const label = LABELS[field];
    const submitted = clean(input[field]);

    if (!submitted) {
      pushFinding(findings, {
        field,
        label,
        submitted: null,
        matched: null,
        status: "not_provided",
        severity: "info",
        explanation: "Not supplied, so no comparison was possible for this field.",
        source: null,
      });
      continue;
    }

    if (!medicine) {
      if (field === "expiresOn") {
        const referenceDate = candidate?.batch?.expiresOn ?? null;
        if (!expiry) {
          pushFinding(findings, {
            field,
            label,
            submitted,
            matched: referenceDate,
            status: "unknown",
            severity: "notice",
            explanation: "The expiry date could not be interpreted. Use DD/MM/YYYY, MM/YYYY or YYYY-MM-DD.",
            source: null,
          });
        } else if (expired) {
          pushFinding(findings, {
            field,
            label,
            submitted,
            matched: referenceDate,
            status: "conflict",
            severity: "warning",
            explanation: `The submitted expiry date (${expiry}) has passed. Expired stock should not be dispensed. This is an expiry observation, not a regulatory recall.`,
            source: null,
          });
        } else {
          pushFinding(findings, {
            field,
            label,
            submitted,
            matched: referenceDate,
            status: "unknown",
            severity: "info",
            explanation: "The expiry date is in the future, but no reference record was available to compare it against.",
            source: null,
          });
        }
        continue;
      }
      pushFinding(findings, {
        field,
        label,
        submitted,
        matched: null,
        status: "unknown",
        severity: "info",
        explanation: "No reference record matched, so this field could not be compared. An absent reference is not evidence of falsification.",
        source: null,
      });
      continue;
    }

    if (!candidate) {
      pushFinding(findings, {
        field,
        label,
        submitted,
        matched: null,
        status: "unknown",
        severity: "info",
        explanation: "No reference record matched, so this field could not be compared.",
        source: null,
      });
      continue;
    }

    switch (field) {
      case "name": {
        const status: FieldStatus = candidate.exactName
          ? "match"
          : candidate.nameScore >= thresholds.nameMatchThreshold
            ? "partial"
            : "conflict";
        pushFinding(findings, {
          field,
          label,
          submitted,
          matched: medicine.name,
          status,
          severity: status === "conflict" ? "warning" : "info",
          explanation:
            status === "match"
              ? "Submitted name matches the reference product name after normalisation."
              : status === "partial"
                ? `Submitted name is similar to the reference product "${medicine.name}" but not identical. Confirm the brand, strength and pack.`
                : `Submitted name differs from the closest reference product "${medicine.name}". No conclusion about authenticity follows from this alone.`,
          source: sourceLabel,
        });
        break;
      }
      case "brand": {
        if (!medicine.brand) {
          pushFinding(findings, {
            field,
            label,
            submitted,
            matched: null,
            status: "missing",
            severity: "info",
            explanation: "The reference record carries no separate brand name, so a brand comparison was not possible.",
            source: sourceLabel,
          });
          break;
        }
        const score = similarity(submitted, medicine.brand);
        const status: FieldStatus = normalizeName(submitted) === normalizeName(medicine.brand) ? "match" : score >= 0.85 ? "partial" : "conflict";
        pushFinding(findings, {
          field,
          label,
          submitted,
          matched: medicine.brand,
          status,
          severity: status === "conflict" ? "warning" : "info",
          explanation:
            status === "match"
              ? "Brand matches the reference brand."
              : status === "partial"
                ? `Brand is similar to "${medicine.brand}" but not identical.`
                : `Brand differs from the reference brand "${medicine.brand}". Brand-level differences merit manual review.`,
          source: sourceLabel,
        });
        break;
      }
      case "composition": {
        if (!medicine.composition) {
          pushFinding(findings, {
            field,
            label,
            submitted,
            matched: null,
            status: "missing",
            severity: "info",
            explanation: "The reference record carries no composition, so a comparison was not possible.",
            source: sourceLabel,
          });
          break;
        }
        const score = compositionSimilarity(submitted, medicine.composition);
        const status: FieldStatus = score >= 0.8 ? "match" : score >= thresholds.compositionConflictThreshold ? "partial" : "conflict";
        pushFinding(findings, {
          field,
          label,
          submitted,
          matched: medicine.composition,
          status,
          severity: status === "conflict" ? "warning" : "info",
          explanation:
            status === "match"
              ? "Declared composition is consistent with the reference composition."
              : status === "partial"
                ? "Composition partly overlaps the reference. Verify the full ingredient list and strengths."
                : `Declared composition disagrees with the reference composition (${medicine.composition}). A composition difference is a product-identity discrepancy requiring manual verification, not a regulatory finding.`,
          source: sourceLabel,
        });
        break;
      }
      case "strength": {
        if (!medicine.strength) {
          pushFinding(findings, {
            field,
            label,
            submitted,
            matched: null,
            status: "missing",
            severity: "info",
            explanation: "The reference record carries no strength, so a comparison was not possible.",
            source: sourceLabel,
          });
          break;
        }
        const comparison = strengthComparison(submitted, medicine.strength);
        pushFinding(findings, {
          field,
          label,
          submitted,
          matched: medicine.strength,
          status: comparison.status,
          severity: comparison.status === "conflict" ? "warning" : "info",
          explanation: comparison.explanation,
          source: sourceLabel,
        });
        break;
      }
      case "dosageForm": {
        if (!medicine.dosageForm) {
          pushFinding(findings, {
            field,
            label,
            submitted,
            matched: null,
            status: "missing",
            severity: "info",
            explanation: "The reference record carries no dosage form.",
            source: sourceLabel,
          });
          break;
        }
        const submittedFamily = formFamily(submitted);
        const referenceFamily = formFamily(medicine.dosageForm);
        const familyConflict = Boolean(submittedFamily && referenceFamily && submittedFamily !== referenceFamily);
        const score = similarity(submitted, medicine.dosageForm);
        const status: FieldStatus = familyConflict ? "conflict" : score >= 0.8 ? "match" : "partial";
        pushFinding(findings, {
          field,
          label,
          submitted,
          matched: medicine.dosageForm,
          status,
          severity: status === "conflict" ? "notice" : "info",
          explanation:
            status === "match"
              ? "Dosage form is consistent with the reference."
              : status === "partial"
                ? `Dosage form text differs from the reference "${medicine.dosageForm}".`
                : `Submitted dosage form is a different form family from the reference "${medicine.dosageForm}". Confirm the pack presentation.`,
          source: sourceLabel,
        });
        break;
      }
      case "manufacturer": {
        if (!medicine.manufacturerName) {
          pushFinding(findings, {
            field,
            label,
            submitted,
            matched: null,
            status: "missing",
            severity: "info",
            explanation: "The reference record has no manufacturer attribution.",
            source: sourceLabel,
          });
          break;
        }
        const agrees = companiesAgree(submitted, medicine.manufacturerName);
        const score = similarity(submitted, medicine.manufacturerName);
        const status: FieldStatus = agrees ? "match" : score >= thresholds.manufacturerConflictThreshold ? "partial" : "conflict";
        pushFinding(findings, {
          field,
          label,
          submitted,
          matched: medicine.manufacturerName,
          status,
          severity: status === "conflict" ? "warning" : "info",
          explanation:
            status === "match"
              ? "Manufacturer is consistent with the reference record after legal-suffix normalisation."
              : status === "partial"
                ? `Manufacturer is similar to "${medicine.manufacturerName}" but not identical. Check the licensed manufacturer printed on the pack.`
                : `Submitted manufacturer differs from the reference manufacturer "${medicine.manufacturerName}". This is an explicit discrepancy requiring manual verification. It is not by itself evidence of falsification, and the parties may be manufacturer, marketer or distributor.`,
          source: sourceLabel,
        });
        break;
      }
      case "batchNumber": {
        if (!medicine.batches.length) {
          pushFinding(findings, {
            field,
            label,
            submitted,
            matched: null,
            status: "missing",
            severity: "info",
            explanation: "The reference record holds no batch-level data. Batch matching was not possible, and this says nothing about the batch.",
            source: sourceLabel,
          });
          break;
        }
        const referenceValues = medicine.batches.map((batch) => batch.batchNumber).join(", ");
        if (candidate.batch && candidate.batchScore === 1) {
          pushFinding(findings, {
            field,
            label,
            submitted,
            matched: candidate.batch.batchNumber,
            status: "match",
            severity: "info",
            explanation: "Batch number is identical to a batch recorded against the reference product.",
            source: sourceLabel,
          });
        } else if (candidate.batch && candidate.batchScore >= thresholds.batchFuzzyThreshold) {
          pushFinding(findings, {
            field,
            label,
            submitted,
            matched: candidate.batch.batchNumber,
            status: "partial",
            severity: "notice",
            explanation: `Submitted batch closely resembles recorded batch "${candidate.batch.batchNumber}" but is not identical. This may be a transcription or pack-reading error and requires manual verification. It is not treated as a match.`,
            source: sourceLabel,
          });
        } else {
          pushFinding(findings, {
            field,
            label,
            submitted,
            matched: referenceValues,
            status: "unknown",
            severity: "notice",
            explanation: `Batch not found among the ${medicine.batches.length} batch record(s) held for this reference. Batch coverage is partial; a missing batch is not by itself evidence of falsification.`,
            source: sourceLabel,
          });
        }
        break;
      }
      case "manufacturedOn": {
        const submittedDate = effectiveDate(submitted);
        const referenceDate = candidate.batch?.manufacturedOn ?? null;
        if (!submittedDate) {
          pushFinding(findings, {
            field,
            label,
            submitted,
            matched: referenceDate,
            status: "unknown",
            severity: "notice",
            explanation: "The manufacturing date could not be interpreted. Use DD/MM/YYYY, MM/YYYY or YYYY-MM-DD.",
            source: sourceLabel,
          });
          break;
        }
        if (!referenceDate) {
          pushFinding(findings, {
            field,
            label,
            submitted,
            matched: null,
            status: "missing",
            severity: "info",
            explanation: "The matched reference record has no manufacturing date for this batch.",
            source: sourceLabel,
          });
          break;
        }
        const delta = Math.abs(daysBetween(referenceDate, submittedDate));
        const status: FieldStatus = delta <= 31 ? "match" : delta <= 120 ? "partial" : "conflict";
        pushFinding(findings, {
          field,
          label,
          submitted,
          matched: referenceDate,
          status,
          severity: status === "conflict" ? "warning" : "info",
          explanation:
            status === "match"
              ? "Manufacturing date is consistent with the reference batch."
              : `Submitted manufacturing date differs from the reference batch by about ${delta} days.`,
          source: sourceLabel,
        });
        break;
      }
      case "expiresOn": {
        const referenceDate = candidate.batch?.expiresOn ?? null;
        if (!expiry) {
          pushFinding(findings, {
            field,
            label,
            submitted,
            matched: referenceDate,
            status: "unknown",
            severity: "notice",
            explanation: "The expiry date could not be interpreted. Use DD/MM/YYYY, MM/YYYY or YYYY-MM-DD.",
            source: sourceLabel,
          });
          break;
        }
        if (expired) {
          pushFinding(findings, {
            field,
            label,
            submitted,
            matched: referenceDate,
            status: "conflict",
            severity: "warning",
            explanation: `The submitted expiry date (${expiry}) has passed. Expired stock should not be dispensed; refer to the pack and a pharmacist. This is an expiry observation, not a regulatory recall.`,
            source: sourceLabel,
          });
          break;
        }
        if (!referenceDate) {
          pushFinding(findings, {
            field,
            label,
            submitted,
            matched: null,
            status: "missing",
            severity: "info",
            explanation: "No reference expiry date is recorded for this batch.",
            source: sourceLabel,
          });
          break;
        }
        const delta = Math.abs(daysBetween(referenceDate, expiry));
        const status: FieldStatus = delta <= 60 ? "match" : "conflict";
        pushFinding(findings, {
          field,
          label,
          submitted,
          matched: referenceDate,
          status,
          severity: status === "conflict" ? "warning" : "info",
          explanation:
            status === "match"
              ? "Expiry date is consistent with the reference batch."
              : `Submitted expiry date differs from the reference batch by about ${delta} days. This is a packaging or recording discrepancy, not a regulatory recall.`,
          source: sourceLabel,
        });
        break;
      }
      case "licenceNumber": {
        if (!medicine.licenceNumber) {
          pushFinding(findings, {
            field,
            label,
            submitted,
            matched: null,
            status: "missing",
            severity: "info",
            explanation: "No licence reference is held for this record.",
            source: sourceLabel,
          });
          break;
        }
        const score = similarity(normalizeLicence(submitted), normalizeLicence(medicine.licenceNumber));
        const status: FieldStatus =
          normalizeLicence(submitted) === normalizeLicence(medicine.licenceNumber) ? "match" : score >= 0.7 ? "partial" : "conflict";
        pushFinding(findings, {
          field,
          label,
          submitted,
          matched: medicine.licenceNumber,
          status,
          severity: status === "conflict" ? "notice" : "info",
          explanation:
            status === "match"
              ? "Licence number matches the reference value."
              : status === "partial"
                ? "Licence number is similar to the reference value. Licence formats vary by authority."
                : "Licence number differs from the reference value. Confirm it against the issuing regulator; formats vary and a difference does not establish falsification.",
          source: sourceLabel,
        });
        break;
      }
      default:
        break;
    }
  }

  return findings;
}

function reviewReasonLabel(reason: string): string {
  const labels: Record<string, string> = {
    untraceable_source: "Untraceable source",
    different_manufacturer: "Different manufacturer",
    strength_or_form_mismatch: "Strength or form differs",
    batch_not_supplied: "Batch not supplied",
    batch_mismatch: "Different batch",
    manufacturer_not_supplied: "Manufacturer not confirmed",
    unconfirmed_product_match: "Product match unconfirmed",
    scope_unknown: "Scope not stated",
  };
  return labels[reason] ?? "Not applied";
}

function alertToReview(alert: EngineAlert, relevance: RelevanceResult): AlertReview {
  return {
    alertId: alert.id,
    title: alert.title,
    authority: alert.authority,
    publicationDate: alert.publicationDate ?? null,
    scope: alertScopeOf(alert),
    official: relevance.official,
    applied: relevance.applied,
    reason: reviewReasonLabel(relevance.reason),
    detail: relevance.detail,
    sourceUrl: alert.sourceUrl ?? null,
    externalRef: alert.externalRef ?? null,
  };
}

export function verifyMedicine(
  input: VerificationInput,
  medicines: EngineMedicine[],
  alerts: EngineAlert[],
  thresholds: Thresholds = DEFAULT_THRESHOLDS,
  context: VerificationContext = {}
): VerificationResult {
  const name = clean(input.name);
  const batchNumber = clean(input.batchNumber);
  const manufacturer = clean(input.manufacturer);
  const normalizedInput: VerificationInput = { ...input, name: name ?? undefined, batchNumber: batchNumber ?? undefined, manufacturer: manufacturer ?? undefined };

  const candidates = medicines
    .map((medicine) => buildCandidate(medicine, normalizedInput))
    .filter((candidate) => eligible(candidate, normalizedInput, thresholds))
    .sort((a, b) => b.rank - a.rank);

  const best = candidates[0] ?? null;
  const medicine = best?.medicine ?? null;
  const candidateCount = distinctIdentities(candidates);

  const topAlternatives = candidates.filter(
    (candidate) =>
      candidate !== best &&
      candidate.rank >= (best?.rank ?? 0) - 1.5 &&
      (normalizeName(candidate.medicine.name) !== normalizeName(medicine?.name ?? "") ||
        companyKey(candidate.medicine.manufacturerName) !== companyKey(medicine?.manufacturerName))
  );
  const ambiguous = Boolean(best && !manufacturer && best.batchScore !== 1 && topAlternatives.length > 0);

  const sourceLabel = medicine?.sourceName ?? null;
  const findings = compareFields(normalizedInput, medicine, best, thresholds, sourceLabel);
  const expired = Boolean(effectiveExpiry(normalizedInput) && isPast(effectiveExpiry(normalizedInput) as string));

  const appliedAlerts: EngineAlert[] = [];
  const demonstrationAlerts: EngineAlert[] = [];
  const alertReviews: AlertReview[] = [];
  const untraceableOfficial = new Map<number, RelevanceResult>();

  const subject = {
    name,
    batchNumber,
    manufacturer,
    strength: clean(input.strength),
    dosageForm: clean(input.dosageForm),
    medicine,
    // Only a name-established reference may corroborate an alert. A candidate
    // selected solely by batch or by a weak score cannot identify the product.
    referenceEstablished: Boolean(best && (best.exactName || best.phraseIdentity || best.brandScore >= 0.92)),
  };

  for (const alert of alerts) {
    if (alert.status !== "active") continue;
    const relevance = assessAlertRelevance(alert, subject);
    if (relevance.relevance === "unrelated") continue;

    if (relevance.relevance === "demonstration") {
      demonstrationAlerts.push(alert);
      continue;
    }

    if (relevance.applied) {
      appliedAlerts.push(alert);
      continue;
    }

    if (relevance.reason === "untraceable_source" && alert.verificationLevel === "official_source") {
      untraceableOfficial.set(alert.id, relevance);
    }
    alertReviews.push(alertToReview(alert, relevance));
  }

  const officialApplied = appliedAlerts.filter((alert) => alert.verificationLevel === "official_source");
  const internalApplied = appliedAlerts.filter((alert) => alert.verificationLevel !== "official_source");
  officialApplied.sort((a, b) => (b.publicationDate ?? "").localeCompare(a.publicationDate ?? ""));
  alertReviews.sort((a, b) => (b.publicationDate ?? "").localeCompare(a.publicationDate ?? ""));

  const conflicts = findings.filter((finding) => finding.status === "conflict");
  const expiryConflict = conflicts.find((finding) => finding.field === "expiresOn");
  const identityConflicts = conflicts.filter((finding) =>
    ["name", "manufacturer", "composition", "strength", "dosageForm"].includes(finding.field)
  );
  const significantConflicts = identityConflicts.concat(
    thresholds.treatExpiredAsConcern && expiryConflict ? [expiryConflict] : []
  );

  let classification: Classification;
  if (!name && !batchNumber) {
    classification = "insufficient_information";
  } else if (officialApplied.length) {
    classification = "official_alert";
  } else if (ambiguous) {
    classification = "insufficient_information";
  } else if (!medicine) {
    classification = internalApplied.length ? "potential_concern" : "unverified_reference";
  } else if (medicine.recordType === "simulated" || medicine.recordType === "user_submitted") {
    // Demonstration and user-submitted records never produce an official or
    // clean outcome, regardless of how many fields happen to agree.
    classification = "unverified_reference";
  } else if (significantConflicts.length || internalApplied.length) {
    classification = "potential_concern";
  } else if (batchNumber) {
    if (best?.batchScore === 1) classification = "no_alert_found";
    else if ((best?.batchScore ?? 0) >= thresholds.batchFuzzyThreshold) classification = "potential_concern";
    else if (!medicine.batches.length) classification = "no_alert_found";
    else classification = "unverified_reference";
  } else {
    classification = "no_alert_found";
  }

  let evidenceLevel: EvidenceLevel;
  if (classification === "insufficient_information") evidenceLevel = "insufficient";
  else if (classification === "official_alert") evidenceLevel = "official";
  else if (medicine?.recordType === "simulated" || medicine?.recordType === "user_submitted") evidenceLevel = "demonstration";
  else if (!medicine) evidenceLevel = "none";
  else if (classification === "no_alert_found") evidenceLevel = best?.batchScore === 1 ? "strong" : "partial";
  else evidenceLevel = "partial";

  const matchedName = medicine && best?.identityEstablished ? medicine.name : null;
  const summaryParts: string[] = [];

  switch (classification) {
    case "insufficient_information": {
      if (ambiguous) {
        summaryParts.push(
          `Several reference products match the submitted name (${candidateCount} distinct records). A batch number or manufacturer is needed to identify which product is being checked, so no classification was inferred.`
        );
      } else if (!name && !batchNumber) {
        summaryParts.push("Not enough identifying detail was supplied. Provide at least a medicine name or a batch number to run a comparison.");
      } else {
        summaryParts.push(
          "The submitted details were not sufficient to identify a single reference product. No conclusion about the medicine was reached."
        );
      }
      break;
    }
    case "official_alert": {
      const alert = officialApplied[0];
      const scope = alertScopeOf(alert);
      summaryParts.push(
        `${officialApplied.length} traceable official alert record(s) apply to the submitted details, most recently from ${alert.authority}${
          scope === "batch" ? ` for batch ${alert.batchNumber}` : scope === "manufacturer" ? " covering the manufacturer" : " covering this product"
        }. Review the alert record before acting.`
      );
      break;
    }
    case "potential_concern": {
      if (internalApplied.length && !significantConflicts.length) {
        summaryParts.push(
          "An administrator-entered review record matches these details. It is not an official regulatory alert and requires manual review."
        );
      } else {
        const labels = significantConflicts.map((finding) => finding.label.toLowerCase());
        const hasExpiry = labels.includes("expiry date");
        const identity = labels.filter((label) => label !== "expiry date");
        if (identity.length) {
          summaryParts.push(
            `The submitted details disagree with the reference record in: ${identity.join(", ")}. This is a potential discrepancy requiring manual verification, not proof that the product is falsified.`
          );
        }
        if (hasExpiry) {
          summaryParts.push("The declared expiry date has passed. Expiry is a date observation, not a regulatory recall.");
        }
      }
      break;
    }
    case "no_alert_found": {
      summaryParts.push(
        medicine
          ? `Reference information for "${medicine.name}" from ${medicine.sourceName ?? "a monitored source"} was found and no applicable official alert was identified in the sources searched. This is not proof of authenticity or safety.`
          : "No applicable official alert was identified in the sources searched. This is not proof of authenticity or safety."
      );
      if (!batchNumber) summaryParts.push("No batch number was supplied, so batch-level evidence was not checked.");
      if (best?.batchScore === 1) summaryParts.push("The submitted batch matches a batch recorded against the reference product.");
      break;
    }
    case "unverified_reference":
    default: {
      if (medicine?.recordType === "simulated") {
        summaryParts.push(
          `The only matching record ("${medicine.name}") is a simulated demonstration entry. It illustrates platform behaviour and is not an authenticated medicine; it cannot support a regulatory or authenticity conclusion.`
        );
      } else if (medicine?.recordType === "user_submitted") {
        summaryParts.push(
          `The only matching record ("${medicine.name}") was user-submitted and has not been independently verified. It cannot support a regulatory or authenticity conclusion.`
        );
      } else if (medicine) {
        summaryParts.push(
          `A reference product ("${medicine.name}") matched, but the submitted batch was not found in the reference dataset. Batch coverage is partial; this is not evidence that the medicine is counterfeit or falsified.`
        );
      } else {
        summaryParts.push(
          "No reference record matched the submitted details. This is not evidence that the medicine is counterfeit or falsified; it means the available sources could not corroborate the product."
        );
      }
      break;
    }
  }

  const missingInformation: string[] = [];
  for (const finding of findings) {
    if (finding.status === "not_provided" && ["name", "batchNumber", "manufacturer"].includes(finding.field)) {
      missingInformation.push(`${finding.label} was not supplied.`);
    }
  }
  if (medicine && !medicine.batches.length && batchNumber) {
    missingInformation.push("The matched reference record has no batch-level data.");
  }
  if (!officialApplied.length && !alertReviews.some((review) => review.official)) {
    missingInformation.push("No official enforcement record was found for this product or batch in the sources searched.");
  }

  const uncertainty: string[] = [];
  if (ambiguous) {
    uncertainty.push(
      `${candidateCount} distinct reference products match the submitted name. The evidence does not establish which one the pack belongs to.`
    );
  }
  if (!batchNumber) uncertainty.push("Without a batch number, batch-specific enforcement notices cannot be checked.");
  if (medicine && !medicine.batches.length) uncertainty.push("The matched reference record contains no batch-level data.");
  if (medicine && batchNumber && best?.batchScore !== 1) {
    uncertainty.push("The batch is not present in reference coverage. Public batch coverage is partial and absence is inconclusive.");
  }
  if (!officialApplied.length) {
    uncertainty.push("No official alert was identified in the sources searched. Absence of an alert is not proof of safety.");
  }
  for (const review of alertReviews.filter((entry) => entry.official).slice(0, 4)) {
    uncertainty.push(`${review.reason}: ${review.detail}`);
  }
  if (untraceableOfficial.size) {
    uncertainty.push(
      `${untraceableOfficial.size} official-source record(s) could not be verified as traceable and were not applied.`
    );
  }
  if (demonstrationAlerts.length) {
    uncertainty.push(`${demonstrationAlerts.length} simulated demonstration alert(s) were excluded from the evidence and classification.`);
  }
  if (expired) uncertainty.push("The submitted expiry date has passed; expiry is not a regulatory recall.");

  const nextSteps = buildNextSteps(classification, {
    medicine,
    batchNumber,
    conflicts: significantConflicts,
    officialApplied,
    ambiguous,
  });

  const sources: EvidenceSource[] = [];
  if (medicine && best?.identityEstablished) {
    sources.push({
      name: medicine.sourceName ?? "Reference dataset",
      kind: medicine.recordType,
      url: medicine.sourceUrl ?? null,
      reference: medicine.sourceReference ?? null,
      retrievedAt: medicine.retrievedAt ?? null,
      note:
        medicine.recordType === "simulated"
          ? "Simulated reference record — demonstration only, not an authenticated medicine."
          : medicine.recordType === "user_submitted"
            ? "User-submitted record — not independently verified."
            : `${medicine.sourceEvidenceCategory ?? "reference"} record. Product-level reference data; not a regulatory alert.`,
    });
  }
  for (const alert of appliedAlerts) {
    sources.push({
      name: `${alert.authority} — ${alert.title}`,
      kind: alert.verificationLevel === "official_source" ? "official" : "internal",
      url: alert.sourceUrl ?? null,
      reference: alert.externalRef ?? `Alert #${alert.id}`,
      retrievedAt: alert.retrievedAt ?? alert.publicationDate ?? null,
      note: [alert.summary, `Scope: ${alertScopeOf(alert)}`, alert.verificationLevel === "official_source" ? "Official enforcement record." : "Administrator-entered review record; not official regulatory evidence."]
        .filter(Boolean)
        .join(" "),
    });
  }
  for (const source of context.sources ?? []) {
    sources.push(sourceCoverageEntry(source, medicines, alerts));
  }
  if (!(context.sources ?? []).length) {
    sources.push({
      name: "Reference set supplied to the evidence engine",
      kind: "internal",
      url: null,
      reference: `${medicines.length} medicine record(s), ${alerts.length} alert record(s)`,
      retrievedAt: null,
      note: "Source coverage metadata was not available in this context, so coverage limits cannot be stated beyond the records supplied.",
    });
  }

  const limitations = buildLimitations({ medicine, appliedAlerts, batchNumber, contextSources: context.sources ?? [], expired });

  return {
    classification,
    evidenceLevel,
    engineVersion: ENGINE_VERSION,
    summary: summaryParts.join(" "),
    limitations,
    findings,
    sources,
    alerts: appliedAlerts,
    alertReviews,
    demonstrationAlerts,
    missingInformation,
    uncertainty,
    nextSteps,
    matchedMedicineId: medicine && best?.identityEstablished ? medicine.id : null,
    matchedBatchId: best?.batchScore === 1 ? best.batch?.id ?? null : null,
    matchedName,
    matchedRecordType: medicine && best?.identityEstablished ? medicine.recordType : null,
    candidateCount,
    expired,
  };
}

function buildNextSteps(
  classification: Classification,
  context: {
    medicine: EngineMedicine | null;
    batchNumber: string | null;
    conflicts: FieldFinding[];
    officialApplied: EngineAlert[];
    ambiguous: boolean;
  }
): string[] {
  const steps: string[] = [];
  if (classification === "official_alert") {
    steps.push("Read the cited alert and compare its batch, strength and product scope with the pack in hand.");
    steps.push("Quarantine the product pending confirmation and contact the dispensing pharmacy or the issuing authority.");
    steps.push("Record the batch and quantity; do not rely on this report alone as an authenticity determination.");
    return steps;
  }
  if (classification === "potential_concern") {
    for (const conflict of context.conflicts.slice(0, 3)) {
      steps.push(`Re-check the printed ${conflict.label.toLowerCase()} against the pack and the reference value.`);
    }
    steps.push("Ask the dispensing pharmacist or manufacturer to confirm the batch and product presentation.");
    steps.push("If the discrepancy cannot be explained, report it to the relevant regulatory authority.");
    return steps;
  }
  if (classification === "no_alert_found") {
    steps.push("Confirm the batch number and expiry printing with the manufacturer or the national regulator; reference batch coverage is partial.");
    steps.push("Treat this result as corroboration of reference data only, not as an authenticity or safety certificate.");
    if (!context.batchNumber) steps.push("Re-run the check with the batch number to enable batch-specific evidence.");
    return steps;
  }
  if (classification === "unverified_reference") {
    if (context.medicine) {
      steps.push("Ask the manufacturer or regulator to confirm the batch number, since it is not in the available reference data.");
    } else {
      steps.push("Check the spelling of the brand, batch and manufacturer, then retry with the full pack label.");
    }
    steps.push("Verify the product through the manufacturer's own authentication channel or the national regulator.");
    steps.push("Do not treat the absence of a reference record as evidence of counterfeiting.");
    return steps;
  }
  steps.push("Provide the brand, batch number and manufacturer exactly as printed, or use SmartScan on the pack label.");
  if (context.ambiguous) steps.push("Add a batch number or manufacturer to distinguish between reference products with similar names.");
  steps.push("Do not treat this result as an assessment of authenticity.");
  return steps;
}

function sourceCoverageEntry(source: EvidenceSourceInfo, medicines: EngineMedicine[], alerts: EngineAlert[]): EvidenceSource {
  const category = source.evidenceCategory;
  let count = 0;
  if (category === "enforcement") {
    count = alerts.filter((alert) => alert.verificationLevel === "official_source" && alert.sourceKey === source.key).length;
  } else if (category === "label") {
    count = medicines.filter((medicine) => medicine.recordType === "official" && medicine.sourceName === source.name).length;
  } else if (category === "simulated") {
    count =
      medicines.filter((medicine) => medicine.recordType === "simulated").length +
      alerts.filter((alert) => isDemonstrationAlert(alert)).length;
  }

  const searched = source.enabled && ["enforcement", "label", "simulated"].includes(category);
  const note =
    category === "terminology"
      ? "Not queried by this verification. RxNorm is a terminology reference only and carries no batch or enforcement evidence."
      : searched
        ? `${count} record(s) currently available in this category. ${source.coverageNote ?? ""}`.trim()
        : `Not searched. ${source.coverageNote ?? "No machine-readable interface is configured; coverage is not claimed."}`;

  return {
    name: source.name,
    kind: (source.kind === "official" || source.kind === "licensed" || source.kind === "simulated" ? source.kind : "internal") as EvidenceSource["kind"],
    url: source.docsUrl,
    reference: searched ? `${count} record(s) searched` : "not searched",
    retrievedAt: source.retrievedAt,
    note: `[${category}] ${note}`,
  };
}

function buildLimitations(options: {
  medicine: EngineMedicine | null;
  appliedAlerts: EngineAlert[];
  batchNumber: string | null;
  contextSources: EvidenceSourceInfo[];
  expired: boolean;
}): string {
  const parts = [
    "EvideX compares submitted details with monitored reference datasets; it does not test physical samples, inspect packaging security features or confirm regulatory approval.",
    "A reference match is not proof of authenticity, and the absence of a match is not proof of falsification.",
    "Absence of an alert is not proof of safety.",
    "Batch-level coverage in public datasets is partial; many legitimate batches will not appear.",
  ];
  const hasEnforcement = options.contextSources.some((source) => source.evidenceCategory === "enforcement");
  if (hasEnforcement) {
    parts.push(
      "Official enforcement coverage is limited to records published by the U.S. Food and Drug Administration. No automated CDSCO, NPPA or WHO ingestion is implemented, so this is not complete Indian regulatory coverage."
    );
  }
  if (options.medicine?.recordType === "simulated") {
    parts.push("The matched record is simulated demonstration data, not an authenticated medicine entry.");
  }
  if (options.medicine?.recordType === "user_submitted") {
    parts.push("The matched record was user-submitted and has not been independently verified.");
  }
  if (options.medicine?.retrievedAt) parts.push(`Reference data was retrieved ${options.medicine.retrievedAt}.`);
  if (options.appliedAlerts.length) {
    const retrieved = options.appliedAlerts.map((alert) => alert.retrievedAt).filter(Boolean).sort();
    if (retrieved.length) parts.push(`Applied alert data was retrieved ${retrieved[0]}.`);
  }
  if (options.expired) parts.push("The supplied expiry date has passed; this is a date observation, not a regulatory action.");
  return parts.join(" ");
}

/** Exported for report rendering and tests; identifies the product phrase used. */
export function alertProductPhrase(alert: EngineAlert): string {
  return leadingProductName(alert.medicineName);
}

/** Exported for tests that assert batch comparison is exact, not fuzzy. */
export function alertBatchIsExact(alert: EngineAlert, submitted: string | null | undefined): boolean {
  const left = normalizeBatch(alert.batchNumber);
  const right = normalizeBatch(submitted);
  return Boolean(left && right && left === right);
}

/** Re-exported traceability for admin diagnostics. */
export { alertTraceability };
