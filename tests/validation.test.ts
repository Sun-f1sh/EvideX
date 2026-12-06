import { describe, expect, it } from "vitest";
import {
  alertSchema,
  contactSchema,
  medicineSchema,
  medicineUpdateSchema,
  passwordSchema,
  registerSchema,
  verificationSchema,
} from "../lib/validation";

describe("password policy", () => {
  it("rejects short, letterless or digitless passwords", () => {
    expect(passwordSchema.safeParse("short1").success).toBe(false);
    expect(passwordSchema.safeParse("onlylettershere").success).toBe(false);
    expect(passwordSchema.safeParse("1234567890123").success).toBe(false);
  });

  it("accepts a compliant password", () => {
    expect(passwordSchema.safeParse("Evidence2026").success).toBe(true);
  });
});

describe("registration validation", () => {
  it("normalises email casing and rejects malformed addresses", () => {
    const parsed = registerSchema.safeParse({ name: "Ada Lovelace", email: " ADA@Example.COM ", password: "Evidence2026" });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.email).toBe("ada@example.com");
    expect(registerSchema.safeParse({ name: "A", email: "not-an-email", password: "Evidence2026" }).success).toBe(false);
  });

  it("treats a blank organisation as absent", () => {
    const parsed = registerSchema.parse({ name: "Ada Lovelace", email: "ada@example.com", password: "Evidence2026", organisation: "   " });
    expect(parsed.organisation).toBeUndefined();
  });
});

describe("verification input", () => {
  it("normalises an empty date to undefined and rejects impossible dates", () => {
    const blank = verificationSchema.parse({ name: "Chericof", expiresOn: "" });
    expect(blank.expiresOn).toBeUndefined();

    const invalid = verificationSchema.safeParse({ name: "Chericof", expiresOn: "not-a-date" });
    expect(invalid.success).toBe(false);
  });

  it("accepts month precision dates", () => {
    const parsed = verificationSchema.parse({ name: "Chericof", expiresOn: "11/2027" });
    expect(parsed.expiresOn).toBe("11/2027");
  });

  it("rejects an unknown submission source", () => {
    expect(verificationSchema.safeParse({ name: "Chericof", source: "email" }).success).toBe(false);
  });
});

describe("medicine schema", () => {
  it("defaults record type and status without inventing official provenance", () => {
    const parsed = medicineSchema.parse({ name: "Example Medicine" });
    expect(parsed.recordType).toBe("simulated");
    expect(parsed.status).toBe("active");
  });

  it("allows partial updates", () => {
    const parsed = medicineUpdateSchema.parse({ strength: "500mg" });
    expect(parsed.strength).toBe("500mg");
    expect(parsed.name).toBeUndefined();
  });

  it("requires a batch number when a batch is supplied", () => {
    expect(medicineSchema.safeParse({ name: "Example", batches: [{ batchNumber: "" }] }).success).toBe(false);
  });
});

describe("alert schema", () => {
  const valid = {
    title: "Class II recall — example batch",
    alertType: "recall",
    medicineName: "Chericof",
    authority: "U.S. Food and Drug Administration",
    severity: "high",
    sourceUrl: "https://api.fda.gov/drug/enforcement.json",
    summary: "The issuing authority published a recall notice for this batch and product.",
  };

  it("requires a traceable source URL", () => {
    expect(alertSchema.safeParse({ ...valid, sourceUrl: "not-a-url" }).success).toBe(false);
  });

  it("defaults manually created alerts to draft", () => {
    expect(alertSchema.parse(valid).status).toBe("draft");
  });

  it("requires a descriptive summary", () => {
    expect(alertSchema.safeParse({ ...valid, summary: "short" }).success).toBe(false);
  });
});

describe("contact schema", () => {
  it("rejects unknown topics and tiny messages", () => {
    const base = { name: "Ada", email: "ada@example.com", topic: "general", message: "This message is definitely long enough." };
    expect(contactSchema.safeParse(base).success).toBe(true);
    expect(contactSchema.safeParse({ ...base, topic: "sales" }).success).toBe(false);
    expect(contactSchema.safeParse({ ...base, message: "too short" }).success).toBe(false);
  });
});
