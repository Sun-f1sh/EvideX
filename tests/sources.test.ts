import { describe, expect, it } from "vitest";
import { enforcementAlertType, evidenceCategoryFor, explicitBatch } from "../lib/sources";

describe("source ingestion mapping", () => {
  it("maps only records with a recall number to recalls", () => {
    expect(enforcementAlertType({ recall_number: "D-0449-2024" })).toBe("recall");
    expect(enforcementAlertType({ product_description: "Unnumbered enforcement notice" })).toBe("regulatory_notice");
  });

  it("extracts a batch only from an explicit lot or batch statement", () => {
    expect(explicitBatch({ product_description: "Product X, Lot No. AB-12345, 12g" })).toBe("AB-12345");
    expect(explicitBatch({ product_description: "Product Y, batch: ZVT26190" })).toBe("ZVT26190");
  });

  it("does not guess a batch from a product name, NDC or generic wording", () => {
    expect(explicitBatch({ product_description: "Product Batch Formula 40 mg" })).toBeNull();
    expect(explicitBatch({ product_description: "Product Z, NDC 12345-678-90" })).toBeNull();
    expect(explicitBatch({ product_description: "Product Z, lot number of units unknown" })).toBeNull();
  });

  it("keeps enforcement, label, terminology and simulated categories distinct", () => {
    expect(evidenceCategoryFor("fda-openfda-enforcement")).toBe("enforcement");
    expect(evidenceCategoryFor("fda-openfda-label")).toBe("label");
    expect(evidenceCategoryFor("nlm-rxnorm")).toBe("terminology");
    expect(evidenceCategoryFor("evidex-simulated")).toBe("simulated");
    expect(evidenceCategoryFor("cdsco-india")).toBe("none");
  });
});
