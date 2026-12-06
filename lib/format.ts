/** Presentation metadata shared by server and client components. */

export const CLASSIFICATIONS = [
  "official_alert",
  "potential_concern",
  "no_alert_found",
  "unverified_reference",
  "insufficient_information",
] as const;

export type Classification = (typeof CLASSIFICATIONS)[number];

export const CLASSIFICATION_META: Record<
  Classification,
  { label: string; short: string; tone: "critical" | "warning" | "positive" | "neutral" | "muted"; description: string }
> = {
  official_alert: {
    label: "Official Alert Match",
    short: "Official alert",
    tone: "critical",
    description:
      "A traceable enforcement record from a monitored regulatory source applies to this product or batch. Read the cited record; this is not an authenticity determination.",
  },
  potential_concern: {
    label: "Potential Discrepancy",
    short: "Discrepancy",
    tone: "warning",
    description:
      "Submitted details disagree with reference data, or an administrator-entered review record applies. Manual verification is required; this is not proof of falsification.",
  },
  no_alert_found: {
    label: "Reference Information Matched",
    short: "Reference matched",
    tone: "positive",
    description:
      "A reference record corroborates the submitted details and no applicable official alert was found in the sources searched. This is not proof of authenticity or safety.",
  },
  unverified_reference: {
    label: "No Matching Reference Found",
    short: "No reference",
    tone: "neutral",
    description:
      "The available sources could not corroborate the submitted details, or only a simulated or user-submitted record matched. This is not evidence of counterfeiting.",
  },
  insufficient_information: {
    label: "Insufficient Information",
    short: "Insufficient",
    tone: "muted",
    description:
      "The submission did not identify a single reference product closely enough to reach a classification. No adverse inference was drawn.",
  },
};

export const EVIDENCE_LEVELS = ["official", "strong", "partial", "demonstration", "none", "insufficient", "legacy"] as const;
export type EvidenceLevelLabel = (typeof EVIDENCE_LEVELS)[number];

/**
 * Categorical evidence strength. Deliberately not a percentage: EvideX does not
 * have a calibrated probability that a medicine is genuine.
 */
export const EVIDENCE_LEVEL_META: Record<
  EvidenceLevelLabel,
  { label: string; short: string; tone: "critical" | "warning" | "positive" | "neutral" | "muted"; description: string }
> = {
  official: {
    label: "Official alert evidence",
    short: "Official",
    tone: "critical",
    description: "At least one traceable official enforcement record applies. This is evidence about a product or batch, not a finding that this pack is authentic or falsified.",
  },
  strong: {
    label: "Corroborated reference",
    short: "Corroborated",
    tone: "positive",
    description: "A single reference product matched and the submitted batch is recorded. Reference coverage remains partial and this is not proof of authenticity.",
  },
  partial: {
    label: "Partial reference evidence",
    short: "Partial",
    tone: "neutral",
    description: "Some reference fields matched but the batch, manufacturer or other identifiers could not be fully corroborated.",
  },
  demonstration: {
    label: "Demonstration data only",
    short: "Demo only",
    tone: "warning",
    description: "The only match is simulated or user-submitted. It is shown as a demonstration and cannot support a regulatory or authenticity conclusion.",
  },
  none: {
    label: "No reference evidence",
    short: "None",
    tone: "muted",
    description: "No record in the searched sources matched. Absence of a record is not evidence of falsification.",
  },
  insufficient: {
    label: "Insufficient evidence",
    short: "Insufficient",
    tone: "muted",
    description: "The submission did not contain enough identifying detail, or more than one reference product matched, so no finding was made.",
  },
  legacy: {
    label: "Legacy record",
    short: "Legacy",
    tone: "muted",
    description: "This record predates the evidence schema. Its stored classification is retained but its alert linkage and uncertainty notes were not recorded.",
  },
};

export const RECORD_TYPE_META: Record<
  string,
  { label: string; tone: "critical" | "warning" | "positive" | "neutral" | "muted"; note: string }
> = {
  official: {
    label: "Official source",
    tone: "positive",
    note: "Retrieved from a documented government or regulatory interface.",
  },
  licensed: { label: "Licensed data", tone: "neutral", note: "Provided under a licensed data agreement." },
  simulated: {
    label: "Simulated reference",
    tone: "warning",
    note: "Demonstration dataset. Not an authenticated medicine record.",
  },
  user_submitted: { label: "User submitted", tone: "muted", note: "Submitted by a platform user and not independently verified." },
};

export const ALERT_TYPE_META: Record<string, string> = {
  recall: "Recall",
  quality_defect: "Quality defect",
  counterfeit_warning: "Counterfeit warning",
  regulatory_notice: "Regulatory notice",
  batch_warning: "Batch warning",
  manufacturer_notice: "Manufacturer notice",
};

export const SEVERITY_META: Record<string, { label: string; tone: "critical" | "warning" | "positive" | "neutral" | "muted" }> = {
  critical: { label: "Critical", tone: "critical" },
  high: { label: "High", tone: "critical" },
  medium: { label: "Medium", tone: "warning" },
  low: { label: "Low", tone: "neutral" },
};

export const VERIFICATION_LEVEL_META: Record<string, { label: string; tone: "critical" | "warning" | "positive" | "neutral" | "muted" }> = {
  official_source: { label: "Official source", tone: "positive" },
  admin_entered: { label: "Administrator entered", tone: "warning" },
  simulated: { label: "Simulated", tone: "muted" },
};

export const SOURCE_KIND_META: Record<string, { label: string; tone: "critical" | "warning" | "positive" | "neutral" | "muted" }> = {
  official: { label: "Official", tone: "positive" },
  licensed: { label: "Licensed", tone: "neutral" },
  simulated: { label: "Simulated", tone: "muted" },
  internal: { label: "Internal", tone: "neutral" },
};

export const FIELD_STATUS_META: Record<string, { label: string; tone: "critical" | "warning" | "positive" | "neutral" | "muted" }> = {
  match: { label: "Match", tone: "positive" },
  partial: { label: "Partial", tone: "warning" },
  conflict: { label: "Conflict", tone: "critical" },
  missing: { label: "Missing in reference", tone: "neutral" },
  not_provided: { label: "Not provided", tone: "muted" },
  unknown: { label: "No match", tone: "warning" },
};

export const FIELD_LABELS: Record<string, string> = {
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

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(date);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const normalised = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const date = new Date(normalised);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function relativeTime(value: string | null | undefined): string {
  if (!value) return "Never";
  const normalised = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const then = new Date(normalised).getTime();
  if (Number.isNaN(then)) return value;
  const diff = Date.now() - then;
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} d ago`;
  return formatDate(value);
}

export function number(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("en-GB").format(value);
}

export function percent(value: number, decimals = 0): string {
  return `${value.toFixed(decimals)}%`;
}

export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(" ");
}

export function truncate(value: string, length: number): string {
  return value.length > length ? `${value.slice(0, length - 1)}…` : value;
}
