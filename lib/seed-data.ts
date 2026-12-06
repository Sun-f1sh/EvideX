import type { Db } from "./db";
import { normalizeBatch, normalizeName } from "./verification/text";

interface SeedMedicine {
  name: string;
  brand?: string;
  composition: string;
  strength: string;
  dosageForm: string;
  manufacturer: string;
  licence: string;
  category: string;
  description: string;
  sourceRef: string;
  batches: Array<{ number: string; manufacturedOn: string; expiresOn: string; notes?: string }>;
}

/**
 * Demonstration reference set. Every record is stored with record_type = 'simulated'
 * and is rendered with a "Simulated reference" label throughout the product.
 * These are not authenticated medicines and no regulatory body has validated them.
 *
 * They are seeded only when `demoSeedingEnabled()` is true, which is off by
 * default in production so a live deployment never presents demo products as
 * available reference data unless the operator opts in.
 */
const SEED_MEDICINES: SeedMedicine[] = [
  {
    name: "Zincovit",
    brand: "Zincovit",
    composition: "Multivitamin + Multimineral + Grape seed extract",
    strength: "Each tablet: Vitamin C 75 mg, Zinc 15 mg, Vitamin E 15 mg",
    dosageForm: "Film-coated tablet",
    manufacturer: "Apex Laboratories Pvt Ltd",
    licence: "TN-AU-2019-0441",
    category: "Nutritional supplement",
    description:
      "Simulated reference entry used to demonstrate platform behaviour. Composition and batch details are illustrative.",
    sourceRef: "SIM-1013",
    batches: [
      { number: "ZVT26190", manufacturedOn: "2025-03-01", expiresOn: "2027-11-30", notes: "Primary demonstration batch" },
      { number: "ZVT26191", manufacturedOn: "2025-09-10", expiresOn: "2028-02-28" },
    ],
  },
  {
    name: "Chericof",
    brand: "Chericof",
    composition: "Chlorpheniramine maleate + Codeine phosphate",
    strength: "Per 5 ml: Chlorpheniramine maleate 4 mg, Codeine phosphate 10 mg",
    dosageForm: "Oral syrup",
    manufacturer: "Sun Pharmaceutical Industries Ltd",
    licence: "MH-BD-2020-1187",
    category: "Cough preparation",
    description: "Simulated reference entry. Schedule-H cough preparation used for demonstration of alert matching.",
    sourceRef: "SIM-1014",
    batches: [{ number: "L60645", manufacturedOn: "2024-11-15", expiresOn: "2027-04-30", notes: "Demonstration batch" }],
  },
  {
    name: "Calpol 650",
    brand: "Calpol",
    composition: "Paracetamol",
    strength: "650 mg",
    dosageForm: "Tablet",
    manufacturer: "GlaxoSmithKline Pharmaceuticals Ltd",
    licence: "MH-BD-2018-0921",
    category: "Analgesic / antipyretic",
    description: "Simulated reference entry used to demonstrate expiry-related findings.",
    sourceRef: "SIM-1015",
    batches: [{ number: "CP6504A", manufacturedOn: "2023-11-01", expiresOn: "2026-08-31" }],
  },
  {
    name: "Azithral 500",
    brand: "Azithral",
    composition: "Azithromycin",
    strength: "500 mg",
    dosageForm: "Film-coated tablet",
    manufacturer: "Alembic Pharmaceuticals Ltd",
    licence: "GJ-AD-2017-0334",
    category: "Antibiotic (macrolide)",
    description: "Simulated reference entry.",
    sourceRef: "SIM-1016",
    batches: [{ number: "AZ5007B", manufacturedOn: "2025-06-01", expiresOn: "2027-05-31" }],
  },
  {
    name: "Glycomet 500",
    brand: "Glycomet",
    composition: "Metformin hydrochloride",
    strength: "500 mg",
    dosageForm: "Film-coated tablet",
    manufacturer: "USV Pvt Ltd",
    licence: "MH-BD-2016-0455",
    category: "Antidiabetic",
    description: "Simulated reference entry.",
    sourceRef: "SIM-1017",
    batches: [{ number: "GM5003C", manufacturedOn: "2025-01-12", expiresOn: "2027-06-30" }],
  },
  {
    name: "Pan 40",
    brand: "Pan",
    composition: "Pantoprazole sodium",
    strength: "40 mg",
    dosageForm: "Enteric-coated tablet",
    manufacturer: "Alkem Laboratories Ltd",
    licence: "MH-BD-2015-0210",
    category: "Proton pump inhibitor",
    description: "Simulated reference entry.",
    sourceRef: "SIM-1018",
    batches: [{ number: "PN4009D", manufacturedOn: "2025-04-20", expiresOn: "2027-09-30" }],
  },
  {
    name: "Taxim-O 200",
    brand: "Taxim-O",
    composition: "Cefixime",
    strength: "200 mg",
    dosageForm: "Tablet",
    manufacturer: "Alkem Laboratories Ltd",
    licence: "MH-BD-2015-0211",
    category: "Antibiotic (cephalosporin)",
    description: "Simulated reference entry.",
    sourceRef: "SIM-1019",
    batches: [{ number: "TX2005E", manufacturedOn: "2025-07-05", expiresOn: "2027-12-31" }],
  },
  {
    name: "Amoxyclav 625",
    brand: "Amoxyclav",
    composition: "Amoxicillin + Clavulanic acid",
    strength: "500 mg + 125 mg",
    dosageForm: "Film-coated tablet",
    manufacturer: "Micro Labs Ltd",
    licence: "KA-BD-2019-0772",
    category: "Antibiotic (penicillin)",
    description: "Simulated reference entry.",
    sourceRef: "SIM-1020",
    batches: [{ number: "AC6258F", manufacturedOn: "2025-02-18", expiresOn: "2027-01-31" }],
  },
  {
    name: "Monocef 1g",
    brand: "Monocef",
    composition: "Ceftriaxone sodium",
    strength: "1 g",
    dosageForm: "Powder for injection",
    manufacturer: "Aristo Pharmaceuticals Pvt Ltd",
    licence: "MH-BD-2014-0088",
    category: "Antibiotic (cephalosporin)",
    description: "Simulated reference entry.",
    sourceRef: "SIM-1021",
    batches: [{ number: "MC1G2H", manufacturedOn: "2025-05-22", expiresOn: "2027-04-30" }],
  },
  {
    name: "Telma 40",
    brand: "Telma",
    composition: "Telmisartan",
    strength: "40 mg",
    dosageForm: "Tablet",
    manufacturer: "Glenmark Pharmaceuticals Ltd",
    licence: "MH-BD-2016-0642",
    category: "Antihypertensive",
    description: "Simulated reference entry.",
    sourceRef: "SIM-1022",
    batches: [{ number: "TL4006J", manufacturedOn: "2025-03-30", expiresOn: "2027-08-31" }],
  },
  {
    name: "Ecosprin 75",
    brand: "Ecosprin",
    composition: "Acetylsalicylic acid",
    strength: "75 mg",
    dosageForm: "Enteric-coated tablet",
    manufacturer: "USV Pvt Ltd",
    licence: "MH-BD-2013-0021",
    category: "Antiplatelet",
    description: "Simulated reference entry.",
    sourceRef: "SIM-1023",
    batches: [{ number: "EC7504K", manufacturedOn: "2024-12-01", expiresOn: "2026-11-30" }],
  },
  {
    name: "Combiflam",
    brand: "Combiflam",
    composition: "Ibuprofen + Paracetamol",
    strength: "400 mg + 325 mg",
    dosageForm: "Tablet",
    manufacturer: "Sanofi India Ltd",
    licence: "MH-BD-2012-0044",
    category: "Analgesic / antipyretic",
    description: "Simulated reference entry.",
    sourceRef: "SIM-1024",
    batches: [{ number: "CB1002L", manufacturedOn: "2025-08-14", expiresOn: "2028-01-31" }],
  },
  {
    name: "Levocet 5",
    brand: "Levocet",
    composition: "Levocetirizine dihydrochloride",
    strength: "5 mg",
    dosageForm: "Tablet",
    manufacturer: "Dr Reddy's Laboratories Ltd",
    licence: "TG-BD-2018-0112",
    category: "Antihistamine",
    description: "Simulated reference entry.",
    sourceRef: "SIM-1025",
    batches: [{ number: "LC5008M", manufacturedOn: "2025-05-05", expiresOn: "2027-10-31" }],
  },
  {
    name: "Augmentin 625 Duo",
    brand: "Augmentin",
    composition: "Amoxicillin + Clavulanic acid",
    strength: "500 mg + 125 mg",
    dosageForm: "Film-coated tablet",
    manufacturer: "GlaxoSmithKline Pharmaceuticals Ltd",
    licence: "MH-BD-2011-0030",
    category: "Antibiotic (penicillin)",
    description: "Simulated reference entry.",
    sourceRef: "SIM-1026",
    batches: [{ number: "AG6251N", manufacturedOn: "2025-06-25", expiresOn: "2027-05-31" }],
  },
  {
    name: "Metrogyl 400",
    brand: "Metrogyl",
    composition: "Metronidazole",
    strength: "400 mg",
    dosageForm: "Tablet",
    manufacturer: "J B Chemicals & Pharmaceuticals Ltd",
    licence: "MH-BD-2012-0078",
    category: "Antibiotic (nitroimidazole)",
    description: "Simulated reference entry.",
    sourceRef: "SIM-1027",
    batches: [{ number: "MG4007P", manufacturedOn: "2025-01-30", expiresOn: "2027-06-30" }],
  },
  {
    name: "Dolo 650",
    brand: "Dolo",
    composition: "Paracetamol",
    strength: "650 mg",
    dosageForm: "Tablet",
    manufacturer: "Micro Labs Ltd",
    licence: "KA-BD-2017-0501",
    category: "Analgesic / antipyretic",
    description: "Simulated reference entry.",
    sourceRef: "SIM-1028",
    batches: [{ number: "DL6503Q", manufacturedOn: "2025-09-01", expiresOn: "2028-02-29" }],
  },
  {
    name: "Shelcal 500",
    brand: "Shelcal",
    composition: "Calcium carbonate + Vitamin D3",
    strength: "500 mg + 250 IU",
    dosageForm: "Film-coated tablet",
    manufacturer: "Torrent Pharmaceuticals Ltd",
    licence: "GJ-BD-2016-0199",
    category: "Nutritional supplement",
    description: "Simulated reference entry.",
    sourceRef: "SIM-1029",
    batches: [{ number: "SH5006R", manufacturedOn: "2025-02-02", expiresOn: "2027-07-31" }],
  },
  {
    name: "Neurobion Forte",
    brand: "Neurobion",
    composition: "Vitamin B complex",
    strength: "Vitamin B1 10 mg, B6 3 mg, B12 15 mcg",
    dosageForm: "Sugar-coated tablet",
    manufacturer: "Procter & Gamble Health Ltd",
    licence: "MH-BD-2014-0312",
    category: "Nutritional supplement",
    description: "Simulated reference entry.",
    sourceRef: "SIM-1030",
    batches: [{ number: "NB1004S", manufacturedOn: "2025-04-04", expiresOn: "2027-09-30" }],
  },
  {
    name: "Ciplox 500",
    brand: "Ciplox",
    composition: "Ciprofloxacin hydrochloride",
    strength: "500 mg",
    dosageForm: "Film-coated tablet",
    manufacturer: "Cipla Ltd",
    licence: "MH-BD-2013-0155",
    category: "Antibiotic (fluoroquinolone)",
    description: "Simulated reference entry.",
    sourceRef: "SIM-1031",
    batches: [{ number: "CP5009T", manufacturedOn: "2025-03-18", expiresOn: "2027-08-31" }],
  },
  {
    name: "Betadine Gargle",
    brand: "Betadine",
    composition: "Povidone iodine",
    strength: "2% w/v",
    dosageForm: "Gargle solution",
    manufacturer: "Win-Medicare Pvt Ltd",
    licence: "DL-BD-2015-0407",
    category: "Antiseptic",
    description: "Simulated reference entry.",
    sourceRef: "SIM-1032",
    batches: [{ number: "BD2005U", manufacturedOn: "2025-07-19", expiresOn: "2027-12-31" }],
  },
  {
    name: "Sinarest New",
    brand: "Sinarest",
    composition: "Paracetamol + Phenylephrine + Chlorpheniramine",
    strength: "500 mg + 5 mg + 2 mg",
    dosageForm: "Tablet",
    manufacturer: "Centaur Pharmaceuticals Pvt Ltd",
    licence: "MH-BD-2016-0288",
    category: "Cold and flu",
    description: "Simulated reference entry.",
    sourceRef: "SIM-1033",
    batches: [{ number: "SN1007V", manufacturedOn: "2025-08-08", expiresOn: "2028-01-31" }],
  },
  {
    name: "Montair-LC",
    brand: "Montair",
    composition: "Montelukast sodium + Levocetirizine",
    strength: "10 mg + 5 mg",
    dosageForm: "Tablet",
    manufacturer: "Cipla Ltd",
    licence: "MH-BD-2017-0391",
    category: "Respiratory",
    description: "Simulated reference entry.",
    sourceRef: "SIM-1034",
    batches: [{ number: "MT1003W", manufacturedOn: "2025-05-12", expiresOn: "2027-10-31" }],
  },
  {
    name: "Voveran 50",
    brand: "Voveran",
    composition: "Diclofenac sodium",
    strength: "50 mg",
    dosageForm: "Enteric-coated tablet",
    manufacturer: "Novartis India Ltd",
    licence: "MH-BD-2012-0061",
    category: "NSAID",
    description: "Simulated reference entry.",
    sourceRef: "SIM-1035",
    batches: [{ number: "VV5008X", manufacturedOn: "2024-10-10", expiresOn: "2027-03-31" }],
  },
  {
    name: "Thyronorm 50",
    brand: "Thyronorm",
    composition: "Thyroxine sodium",
    strength: "50 mcg",
    dosageForm: "Tablet",
    manufacturer: "Abbott India Ltd",
    licence: "MH-BD-2013-0099",
    category: "Hormone replacement",
    description: "Simulated reference entry.",
    sourceRef: "SIM-1036",
    batches: [{ number: "TH5002Y", manufacturedOn: "2025-06-06", expiresOn: "2027-11-30" }],
  },
];

const DATA_SOURCES = [
  {
    key: "fda-openfda-enforcement",
    name: "FDA openFDA — Drug Enforcement",
    kind: "official",
    authority: "U.S. Food and Drug Administration",
    description:
      "Recalls, withdrawals and safety alerts for drug products published through the openFDA enforcement endpoint.",
    base_url: "https://api.fda.gov/drug/enforcement.json",
    docs_url: "https://open.fda.gov/apis/drug/enforcement/",
    enabled: 1,
    syncable: 1,
    requires_key: 0,
    credential_env: "OPENFDA_API_KEY",
    status: "connected",
    coverage_note:
      "United States market only. Coverage begins 2004 and reflects FDA-published actions; absence of a record is not evidence of product authenticity.",
    reliability: "high",
    rate_limit_note: "Without a key: 240 requests/min and 1,000 requests/day per IP. A key raises the daily quota to 120,000.",
  },
  {
    key: "fda-openfda-label",
    name: "FDA openFDA — Drug Label",
    kind: "official",
    authority: "U.S. Food and Drug Administration",
    description:
      "Structured product labelling (SPL) records including brand name, generic name, manufacturer and dosage form.",
    base_url: "https://api.fda.gov/drug/label.json",
    docs_url: "https://open.fda.gov/apis/drug/label/",
    enabled: 1,
    syncable: 1,
    requires_key: 0,
    credential_env: "OPENFDA_API_KEY",
    status: "connected",
    coverage_note:
      "Label metadata for products marketed in the United States. Label presence confirms a published label, not the authenticity of a physical pack.",
    reliability: "high",
    rate_limit_note: "Shares the openFDA quota with other openFDA endpoints.",
  },
  {
    key: "nlm-rxnorm",
    name: "NLM RxNorm",
    kind: "official",
    authority: "U.S. National Library of Medicine",
    description: "Normalised clinical drug names, used to improve name matching and to suggest canonical names.",
    base_url: "https://rxnav.nlm.nih.gov/REST",
    docs_url: "https://lhncbc.nlm.nih.gov/RxNav/APIs/RxNormAPIs.html",
    enabled: 1,
    syncable: 0,
    requires_key: 0,
    credential_env: null,
    status: "connected",
    coverage_note: "Name normalisation only. RxNorm does not carry batch-level or authenticity data.",
    reliability: "high",
    rate_limit_note: "Public REST service, no published quota. Requests are made on demand only.",
  },
  {
    key: "evidex-simulated",
    name: "EvideX Simulated Reference Set",
    kind: "simulated",
    authority: "EvideX demonstration dataset",
    description:
      "Curated demonstration records shipped with the platform, including the Zincovit and Chericof reference entries. Not authenticated medicines.",
    base_url: null,
    docs_url: null,
    enabled: 1,
    syncable: 0,
    requires_key: 0,
    credential_env: null,
    status: "connected",
    coverage_note: "Simulation only. Records must never be presented as officially authenticated medicines.",
    reliability: "low",
    rate_limit_note: "Internal dataset; no external requests.",
  },
  {
    key: "cdsco-india",
    name: "CDSCO (India)",
    kind: "official",
    authority: "Central Drugs Standard Control Organisation",
    description:
      "India's national regulator publishes recall and quality notices as documents. No public machine-readable API is available.",
    base_url: "https://cdsco.gov.in",
    docs_url: "https://cdsco.gov.in/opencms/opencms/en/Home/",
    enabled: 0,
    syncable: 0,
    requires_key: 0,
    credential_env: null,
    status: "no_api",
    coverage_note:
      "No documented public API. Automated ingestion is not implemented. Official notices can be recorded manually by an administrator with a traceable source URL.",
    reliability: "high",
    rate_limit_note: "Not applicable.",
  },
  {
    key: "nppa-india",
    name: "NPPA (India)",
    kind: "official",
    authority: "National Pharmaceutical Pricing Authority",
    description: "Price notifications and ceiling-price orders, published as documents and spreadsheets.",
    base_url: "https://nppaindia.nic.in",
    docs_url: "https://www.nppa.gov.in/",
    enabled: 0,
    syncable: 0,
    requires_key: 0,
    credential_env: null,
    status: "no_api",
    coverage_note:
      "No public API for recall or authenticity data. Not applicable to the verification engine; pricing ingestion is out of scope.",
    reliability: "high",
    rate_limit_note: "Not applicable.",
  },
  {
    key: "who-alerts",
    name: "WHO Medical Product Alerts",
    kind: "official",
    authority: "World Health Organization",
    description: "WHO medical product alerts and safety information, published as web pages and PDFs.",
    base_url: "https://www.who.int",
    docs_url: "https://www.who.int/teams/regulation-prequalification/incidents-and-substandard-falsified-medical-products",
    enabled: 0,
    syncable: 0,
    requires_key: 0,
    credential_env: null,
    status: "no_api",
    coverage_note:
      "No public structured API. Alerts are web/PDF publications; they can be entered manually with source attribution by an authorised administrator.",
    reliability: "high",
    rate_limit_note: "Not applicable.",
  },
] as const;

const SEED_ALERTS = [
  {
    title: "Simulated quality defect notice — Chericof batch L60645",
    alertType: "quality_defect",
    medicine: "Chericof",
    batch: "L60645",
    severity: "high",
    publicationDate: "2026-09-12",
    summary:
      "Simulated notice created for platform demonstration. Reports a hypothetical sediment observation in a sample from this batch. This is not a real regulatory notice.",
  },
  {
    title: "Simulated counterfeit warning — Azithral 500 batch AZ5009X",
    alertType: "counterfeit_warning",
    medicine: "Azithral 500",
    batch: "AZ5009X",
    severity: "critical",
    publicationDate: "2026-10-02",
    summary:
      "Simulated warning created for platform demonstration, referencing a batch that is not part of the seeded reference set. This is not a real regulatory notice.",
  },
  {
    title: "Simulated recall — Calpol 650 batch CP6504A",
    alertType: "recall",
    medicine: "Calpol 650",
    batch: "CP6504A",
    severity: "medium",
    publicationDate: "2026-07-28",
    summary:
      "Simulated recall created for platform demonstration. Illustrates how a batch-specific recall is surfaced in a verification report. Not a real regulatory notice.",
  },
  {
    title: "Simulated manufacturer notice — Zincovit packaging update",
    alertType: "manufacturer_notice",
    medicine: "Zincovit",
    batch: null,
    severity: "low",
    publicationDate: "2026-06-15",
    summary:
      "Simulated manufacturer-level notice created for demonstration. Illustrates a medicine-level alert with no batch restriction. Not a real regulatory notice.",
  },
] as const;

const CONFIG_DEFAULTS: Array<[string, unknown]> = [
  [
    "verification.thresholds",
    {
      nameMatchThreshold: 0.55,
      candidateThreshold: 0.45,
      batchFuzzyThreshold: 0.85,
      manufacturerConflictThreshold: 0.55,
      compositionConflictThreshold: 0.5,
      treatExpiredAsConcern: true,
    },
  ],
  ["ocr.settings", { minConfidence: 60, maxUploadMb: 8, languages: ["eng"], preprocess: true }],
  ["retention.settings", { verificationMonths: 0, ocrMonths: 6, auditMonths: 0, note: "0 keeps records indefinitely." }],
  ["export.settings", { reportFooter: "EvideX verification reports are evidence summaries, not authentication certificates." }],
  ["system.settings", { maintenanceMode: false, maintenanceMessage: "" }],
  ["sync.settings", { pageSize: 100, maxRecordsPerRun: 400, scheduleHours: 6 }],
];

/**
 * Whether simulated demonstration medicines and alerts may be seeded.
 *
 * Official reference infrastructure (data sources and configuration defaults)
 * is always provisioned. Demonstration records are not, unless the deployment
 * explicitly opts in with SEED_SIMULATED_DATA=1; production defaults to off.
 */
export function demoSeedingEnabled(): boolean {
  const flag = process.env.SEED_SIMULATED_DATA?.trim().toLowerCase();
  if (flag === "1" || flag === "true" || flag === "yes" || flag === "on") return true;
  if (flag === "0" || flag === "false" || flag === "no" || flag === "off") return false;
  return process.env.NODE_ENV !== "production";
}

/** Evidence categories keep enforcement, label and terminology data separable. */
function evidenceCategoryFor(key: string): string {
  if (key === "fda-openfda-enforcement") return "enforcement";
  if (key === "fda-openfda-label") return "label";
  if (key === "nlm-rxnorm") return "terminology";
  if (key === "evidex-simulated") return "simulated";
  return "none";
}

export async function seedReferenceData(db: Db): Promise<void> {
  for (const source of DATA_SOURCES) {
    await db.run(
      `INSERT INTO data_sources
        (key, name, kind, evidence_category, authority, description, base_url, docs_url, enabled, syncable, requires_key, credential_env,
         status, coverage_note, reliability, rate_limit_note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (key) DO NOTHING`,
      source.key,
      source.name,
      source.kind,
      evidenceCategoryFor(source.key),
      source.authority,
      source.description,
      source.base_url ?? null,
      source.docs_url ?? null,
      source.enabled,
      source.syncable,
      source.requires_key,
      source.credential_env ?? null,
      source.status,
      source.coverage_note,
      source.reliability,
      source.rate_limit_note
    );
  }

  for (const [key, value] of CONFIG_DEFAULTS) {
    await db.run("INSERT INTO app_config (key, value_json) VALUES (?, ?) ON CONFLICT (key) DO NOTHING", key, JSON.stringify(value));
  }

  if (!demoSeedingEnabled()) return;

  const existing = await db.one<{ count: number }>("SELECT COUNT(*) AS count FROM medicines");
  if (Number(existing?.count ?? 0) > 0) return;

  const simulatedSource = await db.one<{ id: number }>("SELECT id FROM data_sources WHERE key = ?", "evidex-simulated");

  const medicineIds = new Map<string, number>();

  for (const medicine of SEED_MEDICINES) {
    await db.run(
      "INSERT INTO manufacturers (name, normalized_name, country) VALUES (?, ?, ?) ON CONFLICT(normalized_name) DO NOTHING",
      medicine.manufacturer,
      normalizeName(medicine.manufacturer),
      "India"
    );
    const manufacturer = await db.one<{ id: number }>(
      "SELECT id FROM manufacturers WHERE normalized_name = ?",
      normalizeName(medicine.manufacturer)
    );
    if (!manufacturer) throw new Error(`Seed manufacturer missing: ${medicine.manufacturer}`);
    const completeness = [
      medicine.name,
      medicine.composition,
      medicine.strength,
      medicine.dosageForm,
      medicine.manufacturer,
      medicine.licence,
      medicine.category,
      medicine.batches.length ? "batch" : "",
    ].filter(Boolean).length;

    const result = await db.run(
      `INSERT INTO medicines
        (name, brand, normalized_name, composition, strength, dosage_form, manufacturer_id, category, record_type, status,
         description, data_source_id, source_ref, retrieved_at, published_at, last_updated_at, completeness)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'simulated', 'active', ?, ?, ?, datetime('now'), datetime('now'), datetime('now'), ?)`,
      medicine.name,
      medicine.brand ?? null,
      normalizeName(medicine.name),
      medicine.composition,
      medicine.strength,
      medicine.dosageForm,
      manufacturer.id,
      medicine.category,
      medicine.description,
      simulatedSource?.id ?? null,
      medicine.sourceRef,
      Math.round((completeness / 8) * 100)
    );
    const medicineId = Number(result.lastInsertRowid);
    medicineIds.set(medicine.name, medicineId);

    for (const batch of medicine.batches) {
      await db.run(
        `INSERT INTO batches (medicine_id, batch_number, normalized_batch, manufactured_on, expires_on, status, notes, data_source_id, retrieved_at)
         VALUES (?, ?, ?, ?, ?, 'active', ?, ?, datetime('now'))`,
        medicineId,
        batch.number,
        normalizeBatch(batch.number),
        batch.manufacturedOn,
        batch.expiresOn,
        batch.notes ?? null,
        simulatedSource?.id ?? null
      );
    }
    // The number is prefixed so a demonstration licence can never be mistaken
    // for a licence issued by a real authority, even out of context.
    await db.run(
      `INSERT INTO licences (number, type, holder, manufacturer_id, authority, valid_from, valid_to)
       VALUES (?, 'Simulated demonstration licence', ?, ?, 'Simulated reference (not a regulator)', NULL, NULL)`,
      `SIM-${medicine.licence}`,
      medicine.manufacturer,
      manufacturer.id
    );
  }

  for (const alert of SEED_ALERTS) {
    const medicineId = medicineIds.get(alert.medicine) ?? null;
    const manufacturer = await db.one<{ manufacturer_id: number }>(
      "SELECT manufacturer_id FROM medicines WHERE id = ?",
      medicineId
    );
    const manufacturerRow = manufacturer
      ? await db.one<{ name: string }>("SELECT name FROM manufacturers WHERE id = ?", manufacturer.manufacturer_id)
      : undefined;
    await db.run(
      `INSERT INTO regulatory_alerts
        (title, alert_type, medicine_id, medicine_name, batch_number, manufacturer_id, manufacturer_name, authority,
         publication_date, scope, severity, source_url, data_source_id, external_ref, status, verification_level, summary,
         retrieved_at, last_checked_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'EvideX simulated dataset (not a regulatory authority)', ?, ?, ?, NULL, ?, ?, 'active', 'simulated', ?, datetime('now'), datetime('now'))`,
      alert.title,
      alert.alertType,
      medicineId,
      alert.medicine,
      alert.batch,
      manufacturer?.manufacturer_id ?? null,
      manufacturerRow?.name ?? null,
      alert.publicationDate,
      alert.batch ? "batch" : alert.alertType === "manufacturer_notice" ? "manufacturer" : "product",
      alert.severity,
      simulatedSource?.id ?? null,
      alert.title,
      alert.summary
    );
  }

  await db.run("UPDATE data_sources SET last_synced_at = datetime('now'), last_sync_status = 'seeded' WHERE key = 'evidex-simulated'");
}
