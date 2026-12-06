import { describe, expect, it } from "vitest";
import { DEFAULT_THRESHOLDS, verifyMedicine, type EngineAlert, type EngineMedicine } from "../lib/verification/engine";

const MEDICINE: EngineMedicine = {
  id: 1,
  name: "Chericof",
  brand: "Chericof",
  composition: "Chlorpheniramine maleate + Codeine phosphate",
  strength: "4 mg + 10 mg per 5 ml",
  dosageForm: "Syrup",
  manufacturerName: "Cipla Ltd",
  licenceNumber: "MFG/2024/1187",
  recordType: "official",
  sourceName: "FDA openFDA — Drug Label",
  sourceKind: "official",
  sourceEvidenceCategory: "label",
  sourceUrl: "https://api.fda.gov/drug/label.json?search=id%3A%22label-1%22",
  sourceReference: "label-1",
  retrievedAt: "2026-11-20T10:00:00Z",
  batches: [
    { id: 11, batchNumber: "L60645", manufacturedOn: "2025-03-01", expiresOn: "2027-11-30", status: "active" },
  ],
};

const SIMULATED: EngineMedicine = {
  ...MEDICINE,
  id: 2,
  name: "Zincovit",
  brand: "Zincovit",
  manufacturerName: "Apex Laboratories",
  licenceNumber: "SIM-1013",
  recordType: "simulated",
  sourceName: "EvideX Simulated Reference Set",
  sourceKind: "simulated",
  sourceEvidenceCategory: "simulated",
  sourceReference: "SIM-1013",
  batches: [{ id: 21, batchNumber: "ZVT26190", manufacturedOn: "2025-03-01", expiresOn: "2027-11-30", status: "active" }],
};

const USER_SUBMITTED: EngineMedicine = {
  ...MEDICINE,
  id: 3,
  name: "Chericof",
  recordType: "user_submitted",
  sourceName: "User submission",
  sourceKind: "internal",
  sourceEvidenceCategory: "none",
  sourceReference: "user-3",
};

const PAN: EngineMedicine = {
  ...MEDICINE,
  id: 4,
  name: "Pan 40",
  brand: "Pan",
  composition: "Pantoprazole sodium",
  strength: "40 mg",
  dosageForm: "Enteric-coated tablet",
  manufacturerName: "Alkem Laboratories Ltd",
  licenceNumber: "MH-BD-2015-0210",
  batches: [{ id: 41, batchNumber: "PN4009D", manufacturedOn: "2025-04-20", expiresOn: "2027-09-30", status: "active" }],
};

const OFFICIAL_BATCH_ALERT: EngineAlert = {
  id: 501,
  title: "Class II recall — Chericof syrup, batch L60645",
  alertType: "recall",
  medicineId: null,
  medicineName: "Chericof",
  batchNumber: "L60645",
  manufacturerName: "Cipla Ltd",
  authority: "U.S. Food and Drug Administration",
  publicationDate: "2026-10-01",
  severity: "high",
  verificationLevel: "official_source",
  sourceUrl: "https://api.fda.gov/drug/enforcement.json?search=recall_number%3A%22D-123-2026%22&limit=1",
  summary: "Recall notice for the referenced batch.",
  status: "active",
  externalRef: "D-123-2026",
  scope: "batch",
  retrievedAt: "2026-12-01T09:00:00Z",
  sourceKey: "fda-openfda-enforcement",
  sourceKind: "official",
  sourceAuthority: "U.S. Food and Drug Administration",
  sourceEvidenceCategory: "enforcement",
};

const OFFICIAL_PRODUCT_ALERT: EngineAlert = {
  ...OFFICIAL_BATCH_ALERT,
  id: 502,
  title: "Class II recall — Chericof oral syrup",
  batchNumber: null,
  scope: "product",
  externalRef: "D-124-2026",
};

const SIMULATED_ALERT: EngineAlert = {
  ...OFFICIAL_BATCH_ALERT,
  id: 601,
  title: "Simulated quality defect notice — Chericof batch L60645",
  authority: "EvideX simulated dataset (not a regulatory authority)",
  verificationLevel: "simulated",
  sourceUrl: null,
  externalRef: "SIM-ALERT-1",
  sourceKey: "evidex-simulated",
  sourceKind: "simulated",
  sourceEvidenceCategory: "simulated",
};

const base = {
  name: "Chericof",
  batchNumber: "L60645",
  manufacturer: "Cipla Ltd",
  composition: "Chlorpheniramine maleate + Codeine phosphate",
  strength: "4 mg + 10 mg per 5 ml",
  dosageForm: "Syrup",
  licenceNumber: "MFG/2024/1187",
  expiresOn: "2027-11-30",
};

function run(
  input: Record<string, string | undefined>,
  alerts: EngineAlert[] = [],
  medicines: EngineMedicine[] = [MEDICINE]
) {
  return verifyMedicine(input, medicines, alerts, DEFAULT_THRESHOLDS, { sources: [] });
}

function finding(result: ReturnType<typeof run>, field: string) {
  return result.findings.find((entry) => entry.field === field);
}

describe("evidence boundaries and classification", () => {
  it("1. exact medicine and exact batch produces a corroborated reference outcome, not a safety guarantee", () => {
    const result = run(base);
    expect(result.classification).toBe("no_alert_found");
    expect(result.evidenceLevel).toBe("strong");
    expect(result.matchedBatchId).toBe(11);
    expect(finding(result, "batchNumber")?.status).toBe("match");
    expect(result.summary).toMatch(/not proof of authenticity or safety/i);
  });

  it("2. exact medicine with a different batch does not become an exact match", () => {
    const result = run({ ...base, batchNumber: "ZZ99999" });
    expect(result.classification).toBe("unverified_reference");
    expect(result.matchedBatchId).toBeNull();
    expect(finding(result, "batchNumber")?.status).toBe("unknown");
    expect(result.summary).toMatch(/submitted batch was not found/i);
    expect(result.summary).toMatch(/not evidence that the medicine is counterfeit/i);
  });

  it("3. a near-match batch is a discrepancy requiring manual verification, never an exact match", () => {
    const result = run({ ...base, batchNumber: "L60646" });
    expect(result.classification).toBe("potential_concern");
    expect(result.evidenceLevel).toBe("partial");
    expect(result.matchedBatchId).toBeNull();
    expect(finding(result, "batchNumber")?.status).toBe("partial");
    expect(finding(result, "batchNumber")?.explanation).toMatch(/not treated as a match/i);
  });

  it("4. a manufacturer mismatch is an explicit, explained discrepancy", () => {
    const result = run({ ...base, manufacturer: "Zenith Biotech Industries" });
    expect(result.classification).toBe("potential_concern");
    const manufacturer = finding(result, "manufacturer");
    expect(manufacturer?.status).toBe("conflict");
    expect(manufacturer?.explanation).toMatch(/manual verification/i);
    expect(manufacturer?.explanation).toMatch(/not by itself evidence of falsification/i);
  });

  it("5. a similar name with a different composition is not accepted as the same product", () => {
    const result = run({ ...base, name: "Chericof Plus", composition: "Paracetamol + Cetirizine" });
    expect(result.classification).toBe("potential_concern");
    expect(finding(result, "name")?.status).toBe("partial");
    expect(finding(result, "composition")?.status).toBe("conflict");
  });

  it("6. a similar name with a different strength or dosage form is flagged", () => {
    const result = run({ ...base, strength: "500 mg", dosageForm: "Tablet" });
    expect(result.classification).toBe("potential_concern");
    expect(finding(result, "strength")?.status).toBe("conflict");
    expect(finding(result, "dosageForm")?.status).toBe("conflict");
  });

  it("7. an unknown medicine is reported as no matching reference, not as counterfeit", () => {
    const result = run({ name: "Unlisted Compound", batchNumber: "ZZ00000", manufacturer: "Unknown Labs" });
    expect(result.classification).toBe("unverified_reference");
    expect(result.matchedName).toBeNull();
    expect(result.evidenceLevel).toBe("none");
    expect(result.summary).toMatch(/not evidence that the medicine is counterfeit or falsified/i);
  });

  it("8. a known medicine with no batch supplied is distinguishable from an unknown medicine", () => {
    const result = run({ name: "Chericof", manufacturer: "Cipla Ltd" });
    expect(result.classification).toBe("no_alert_found");
    expect(result.evidenceLevel).toBe("partial");
    expect(result.matchedName).toBe("Chericof");
    expect(finding(result, "batchNumber")?.status).toBe("not_provided");
    expect(result.summary).toMatch(/batch-level evidence was not checked/i);
  });

  it("9. expiry information is never presented as a regulatory recall", () => {
    const result = run({ ...base, expiresOn: "2024-01-31" });
    expect(result.classification).toBe("potential_concern");
    expect(result.expired).toBe(true);
    expect(result.alerts).toHaveLength(0);
    expect(finding(result, "expiresOn")?.explanation).toMatch(/not a regulatory recall/i);
    expect(result.summary).toMatch(/not a regulatory recall/i);
  });

  it("10. an official product-wide alert produces an official alert match", () => {
    const result = run({ name: "Chericof", manufacturer: "Cipla Ltd" }, [OFFICIAL_PRODUCT_ALERT]);
    expect(result.classification).toBe("official_alert");
    expect(result.evidenceLevel).toBe("official");
    expect(result.alerts).toHaveLength(1);
    expect(result.alerts[0].externalRef).toBe("D-124-2026");
  });

  it("11. an official batch alert applies only to the named batch", () => {
    const matching = run(base, [OFFICIAL_BATCH_ALERT]);
    expect(matching.classification).toBe("official_alert");

    const different = run({ ...base, batchNumber: "ZZ99999" }, [OFFICIAL_BATCH_ALERT]);
    expect(different.classification).not.toBe("official_alert");
    expect(different.alerts).toHaveLength(0);
    expect(different.alertReviews.some((review) => review.reason === "Different batch")).toBe(true);
  });

  it("12. an official alert naming a different manufacturer is not applied and is explained", () => {
    const result = run({ ...base, manufacturer: "Zenith Biotech Industries" }, [OFFICIAL_BATCH_ALERT]);
    expect(result.classification).not.toBe("official_alert");
    expect(result.alerts).toHaveLength(0);
    const review = result.alertReviews.find((entry) => entry.reason === "Different manufacturer");
    expect(review).toBeTruthy();
    expect(review?.detail).toMatch(/not applied/i);
  });

  it("13. a simulated reference can never produce an official or clean outcome", () => {
    const result = run(
      { name: "Zincovit", batchNumber: "ZVT26190", manufacturer: "Apex Laboratories" },
      [
        {
          ...SIMULATED_ALERT,
          medicineName: "Zincovit",
          batchNumber: "ZVT26190",
          manufacturerName: "Apex Laboratories",
        },
      ],
      [SIMULATED]
    );
    expect(result.classification).toBe("unverified_reference");
    expect(result.evidenceLevel).toBe("demonstration");
    expect(result.alerts).toHaveLength(0);
    expect(result.demonstrationAlerts).toHaveLength(1);
    expect(result.summary).toMatch(/simulated demonstration/i);
  });

  it("14. a user-submitted reference is not independent evidence", () => {
    const result = run(base, [], [USER_SUBMITTED]);
    expect(result.classification).toBe("unverified_reference");
    expect(result.evidenceLevel).toBe("demonstration");
    expect(result.summary).toMatch(/user-submitted/i);
  });

  it("15. an official-source record without traceable identifiers is not official evidence", () => {
    const untraceable: EngineAlert = { ...OFFICIAL_BATCH_ALERT, externalRef: null, sourceUrl: null, retrievedAt: null };
    const result = run(base, [untraceable]);
    expect(result.alerts).toHaveLength(0);
    expect(result.classification).toBe("no_alert_found");
    expect(result.alertReviews.some((review) => review.reason === "Untraceable source")).toBe(true);
    expect(result.uncertainty.join(" ")).toMatch(/could not be verified as traceable/i);
  });
});

describe("regression guards", () => {
  it("a simulated alert cannot create an official alert finding", () => {
    const result = run(base, [SIMULATED_ALERT]);
    expect(result.classification).toBe("no_alert_found");
    expect(result.alerts).toHaveLength(0);
    expect(result.summary).toMatch(/no applicable official alert was identified/i);
  });

  it("a simulated alert cannot change the classification of an official match", () => {
    const clean = run(base);
    const withSimulation = run(base, [SIMULATED_ALERT]);
    expect(withSimulation.classification).toBe(clean.classification);
    expect(withSimulation.evidenceLevel).toBe(clean.evidenceLevel);
  });

  it("a similar medicine name cannot trigger an unrelated recall", () => {
    const unrelated: EngineAlert = {
      ...OFFICIAL_PRODUCT_ALERT,
      medicineName: "Pantoprazole 40 mg Delayed-Release Tablet",
      manufacturerName: "Alkem Laboratories Ltd",
    };
    const result = run({ name: "Pan 40", manufacturer: "Alkem Laboratories Ltd" }, [unrelated], [PAN]);
    expect(result.classification).toBe("no_alert_found");
    expect(result.alerts).toHaveLength(0);
  });

  it("a long product description does not match unrelated labels through a shared token", () => {
    const equate: EngineMedicine = {
      ...MEDICINE,
      id: 20,
      name: "Equate Honey Lemon Cough Drops",
      // openFDA label records store the full product name in the brand field.
      brand: "Equate Honey Lemon Cough Drops",
      composition: "Menthol",
      strength: null,
      dosageForm: "Cough drops",
      manufacturerName: "Walmart Inc.",
      batches: [],
    };
    const dna: EngineMedicine = {
      ...MEDICINE,
      id: 21,
      name: "DNA Pancreas Formula",
      brand: "DNA Pancreas Formula",
      composition: null,
      strength: null,
      dosageForm: null,
      manufacturerName: "DNA Labs",
      batches: [],
    };
    const alert: EngineAlert = {
      ...OFFICIAL_PRODUCT_ALERT,
      id: 700,
      medicineName: "Weiner Boner Honey, 12g packet, 100% Organic Formula.",
      manufacturerName: "Pyramids Wholesale Inc.",
      scope: "unknown",
      batchNumber: null,
      externalRef: "D-0449-2024",
    };
    const result = run({ name: "Weiner Boner Honey, 12g packet, 100% Organic Formula." }, [alert], [equate, dna]);
    expect(result.matchedName).toBeNull();
    expect(result.classification).toBe("official_alert");
    expect(result.alerts).toHaveLength(1);
    expect(result.sources.some((source) => source.name.includes("DNA Pancreas"))).toBe(false);
  });

  it("a batch-only candidate cannot establish an official product alert", () => {
    const dna: EngineMedicine = {
      ...MEDICINE,
      id: 30,
      name: "DNA Pancreas Formula",
      brand: "DNA Pancreas Formula",
      composition: null,
      strength: null,
      dosageForm: null,
      manufacturerName: "DNA Labs",
      licenceNumber: null,
      batches: [{ id: 301, batchNumber: "DNA-77", status: "active" }],
    };
    const alert: EngineAlert = {
      ...OFFICIAL_PRODUCT_ALERT,
      id: 701,
      medicineName: "DNA Pancreas Formula",
      manufacturerName: "DNA Labs",
      externalRef: "D-DNA-1",
      scope: "product",
    };
    const result = run({ batchNumber: "DNA-77", manufacturer: "DNA Labs" }, [alert], [dna]);
    expect(result.classification).not.toBe("official_alert");
    expect(result.alerts).toHaveLength(0);
    // The batch + manufacturer identify the reference, but the reference alone
    // must not establish the alert.
    expect(result.matchedName).toBe("DNA Pancreas Formula");
  });

  it("an ingredient mentioned late in a long description does not identify a reference product", () => {
    const vitamin: EngineMedicine = {
      ...MEDICINE,
      id: 31,
      name: "Vitamin C",
      brand: "Vitamin C",
      composition: "Ascorbic acid",
      strength: null,
      dosageForm: null,
      manufacturerName: "Example Labs",
      batches: [],
    };
    const result = run({ name: "Honey Lemon Cough Drops with Vitamin C" }, [], [vitamin]);
    expect(result.matchedName).toBeNull();
    expect(result.classification).toBe("unverified_reference");
  });

  it("a missing alert cannot produce a safety guarantee", () => {
    const result = run(base);
    expect(result.uncertainty.join(" ")).toMatch(/Absence of an alert is not proof of safety/i);
    expect(result.limitations).toMatch(/Absence of an alert is not proof of safety/i);
    expect(result.limitations).toMatch(/reference match is not proof of authenticity/i);
  });

  it("drug-label reference records cannot be interpreted as recalls", () => {
    const result = run(base, [], [MEDICINE]);
    expect(MEDICINE.sourceEvidenceCategory).toBe("label");
    expect(result.classification).toBe("no_alert_found");
    expect(result.alerts).toHaveLength(0);
  });

  it("unknown medicine and known medicine with missing batch are structurally distinguishable", () => {
    const unknown = run({ name: "Nothing Listed", batchNumber: "QQ000" });
    const known = run({ name: "Chericof", manufacturer: "Cipla Ltd" });
    expect(unknown.matchedName).toBeNull();
    expect(known.matchedName).toBe("Chericof");
    expect(unknown.evidenceLevel).toBe("none");
    expect(known.evidenceLevel).toBe("partial");
  });

  it("conflicting evidence produces an insufficient, cautious result", () => {
    const duplicate: EngineMedicine = { ...MEDICINE, id: 9, manufacturerName: "Another Pharma Ltd", licenceNumber: "OTH-1" };
    const result = run({ name: "Chericof" }, [], [MEDICINE, duplicate]);
    expect(result.classification).toBe("insufficient_information");
    expect(result.evidenceLevel).toBe("insufficient");
    expect(result.uncertainty.join(" ")).toMatch(/distinct reference products/i);
    expect(result.nextSteps.join(" ")).toMatch(/batch number or manufacturer/i);
  });
});
