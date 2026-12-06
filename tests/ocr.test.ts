import { describe, expect, it } from "vitest";
import { parseOcrText } from "../lib/ocr/parse";

const PACK_TEXT = [
  "Zincovit",
  "Batch No: ZVT26190",
  "Mfg Date: 03/2025",
  "Exp Date: 02/2027",
  "Apex Laboratories Pvt Ltd",
  "Syrup",
].join("\n");

describe("OCR text extraction", () => {
  it("extracts batch, dates, manufacturer and dosage form from pack text", () => {
    const parsed = parseOcrText(PACK_TEXT, 82);
    expect(parsed.fields.name).toBe("Zincovit");
    expect(parsed.fields.batchNumber).toBe("ZVT26190");
    expect(parsed.fields.manufacturedOn).toBe("2025-03-01");
    expect(parsed.fields.expiresOn).toBe("2027-02-01");
    expect(parsed.fields.manufacturer).toBe("Apex Laboratories Pvt Ltd");
    expect(parsed.fields.dosageForm).toBe("Oral liquid");
    expect(parsed.warnings.join(" ")).not.toMatch(/Batch number was not recognised/);
  });

  it("keeps missing fields explicit and flags them instead of inventing values", () => {
    const parsed = parseOcrText("Unreadable pack photo", 45);
    expect(parsed.fields.batchNumber).toBeUndefined();
    expect(parsed.fields.expiresOn).toBeUndefined();
    expect(parsed.warnings.join(" ")).toMatch(/Batch number was not recognised/);
    expect(parsed.warnings.join(" ")).toMatch(/Expiry date was not recognised/);
    expect(parsed.warnings.join(" ")).toMatch(/low/i);
  });

  it("never emits confidence outside 0-100", () => {
    const parsed = parseOcrText(PACK_TEXT, 500);
    for (const value of Object.values(parsed.confidence)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(100);
    }
  });
});
