import { z } from "zod";
import { parseDate } from "./verification/text";

/** Trims optional text and normalises an empty string to `undefined`. */
const optionalText = (max: number, message?: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .optional()
    .transform((value) => (value ? value : undefined));

/** Accepts DD/MM/YYYY, MM/YYYY or YYYY-MM-DD and normalises blanks to `undefined`. */
const optionalDate = z
  .string()
  .trim()
  .max(32)
  .optional()
  .refine((value) => !value || Boolean(parseDate(value)), "Use DD/MM/YYYY, MM/YYYY or YYYY-MM-DD for dates.")
  .transform((value) => (value ? value : undefined));

export const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(200, "Password is too long.")
  .refine((value) => /[A-Za-z]/.test(value), "Include at least one letter.")
  .refine((value) => /[0-9]/.test(value), "Include at least one number.");

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name.").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(200),
  password: passwordSchema,
  organisation: optionalText(120),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(10, "Reset link is invalid."),
  password: passwordSchema,
});

export const verifyEmailSchema = z.object({
  token: z.string().min(10, "Verification link is invalid."),
});

export const profileSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name.").max(80),
  organisation: optionalText(120),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password."),
  password: passwordSchema,
});

export const expirySchema = z.object({
  scope: z.enum(["verification", "ocr", "all"]),
});

export const verificationSchema = z.object({
  name: optionalText(160),
  brand: optionalText(120),
  batchNumber: optionalText(64),
  manufacturer: optionalText(160),
  manufacturedOn: optionalDate,
  expiresOn: optionalDate,
  licenceNumber: optionalText(64),
  composition: optionalText(400),
  strength: optionalText(120),
  dosageForm: optionalText(120),
  source: z.enum(["manual", "smartscan"]).optional(),
  scanId: z.number().int().positive().optional(),
});

export const batchInputSchema = z.object({
  batchNumber: z.string().trim().min(1, "Batch number is required.").max(64),
  manufacturedOn: optionalDate,
  expiresOn: optionalDate,
  status: z.enum(["active", "recalled", "archived"]).optional(),
  notes: optionalText(300),
});

export const medicineSchema = z.object({
  name: z.string().trim().min(2, "Medicine name is required.").max(160),
  brand: optionalText(120),
  composition: optionalText(400),
  strength: optionalText(120),
  dosageForm: optionalText(120),
  manufacturerName: optionalText(160),
  licenceNumber: optionalText(64),
  category: optionalText(120),
  description: optionalText(1000),
  recordType: z.enum(["official", "licensed", "simulated", "user_submitted"]).default("simulated"),
  status: z.enum(["active", "archived"]).default("active"),
  sourceUrl: optionalText(500),
  sourceReference: optionalText(200),
  riskNote: optionalText(500),
  batches: z.array(batchInputSchema).max(40).optional(),
});

export const medicineUpdateSchema = medicineSchema.partial();

export const alertSchema = z.object({
  title: z.string().trim().min(6, "Provide a descriptive title.").max(220),
  alertType: z.enum([
    "recall",
    "quality_defect",
    "counterfeit_warning",
    "regulatory_notice",
    "batch_warning",
    "manufacturer_notice",
  ]),
  medicineName: z.string().trim().min(2, "Medicine name is required.").max(160),
  batchNumber: optionalText(64),
  manufacturerName: optionalText(160),
  scope: z.enum(["product", "batch", "manufacturer", "unknown"]).optional(),
  authority: z.string().trim().min(3, "Issuing authority is required.").max(160),
  publicationDate: optionalDate,
  severity: z.enum(["low", "medium", "high", "critical"]),
  sourceUrl: z
    .string()
    .trim()
    .url("A traceable source URL is required.")
    .max(500),
  summary: z.string().trim().min(20, "Describe what the alert says and its scope.").max(2000),
  status: z.enum(["draft", "active", "archived"]).default("draft"),
});

export const alertUpdateSchema = alertSchema.partial();

export const userUpdateSchema = z.object({
  role: z.enum(["standard_user", "pharmacist", "analyst", "admin", "super_admin"]).optional(),
  status: z.enum(["active", "suspended"]).optional(),
  reason: optionalText(300),
});

export const sourceUpdateSchema = z.object({
  enabled: z.boolean().optional(),
  coverageNote: optionalText(1000),
  notes: optionalText(500),
});

export const configSchema = z.object({
  verification: z
    .object({
      nameMatchThreshold: z.number().min(0.3).max(0.95).optional(),
      candidateThreshold: z.number().min(0.2).max(0.9).optional(),
      batchFuzzyThreshold: z.number().min(0.6).max(0.99).optional(),
      manufacturerConflictThreshold: z.number().min(0.3).max(0.9).optional(),
      compositionConflictThreshold: z.number().min(0.3).max(0.9).optional(),
      treatExpiredAsConcern: z.boolean().optional(),
    })
    .optional(),
  ocr: z
    .object({
      minConfidence: z.number().min(10).max(95).optional(),
      maxUploadMb: z.number().min(1).max(20).optional(),
    })
    .optional(),
  retention: z
    .object({
      verificationMonths: z.number().int().min(0).max(120).optional(),
      ocrMonths: z.number().int().min(0).max(120).optional(),
    })
    .optional(),
  export: z.object({ reportFooter: optionalText(300) }).optional(),
  system: z
    .object({
      maintenanceMode: z.boolean().optional(),
      maintenanceMessage: optionalText(300),
    })
    .optional(),
  sync: z
    .object({
      pageSize: z.number().int().min(10).max(200).optional(),
      maxRecordsPerRun: z.number().int().min(20).max(2000).optional(),
      scheduleHours: z.number().int().min(1).max(168).optional(),
    })
    .optional(),
});

export const contactSchema = z.object({
  name: z.string().trim().min(2, "Enter your name.").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  organisation: optionalText(120),
  topic: z.enum(["general", "data-partnership", "security", "regulatory", "press"]),
  message: z.string().trim().min(20, "Tell us a little more (20 characters minimum).").max(2000),
});

export const ocrScanSchema = z.object({
  filename: z.string().trim().min(1).max(200),
  mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]),
  sizeBytes: z.number().int().min(1).max(20 * 1024 * 1024),
  rawText: z.string().max(20000),
  confidence: z.number().min(0).max(100),
  durationMs: z.number().int().min(0).max(180_000),
  clientConfidence: z.record(z.number()).optional(),
});

export const syncRequestSchema = z.object({
  mode: z.enum(["incremental", "full"]).default("incremental"),
});

export const apiKeyEnvSchema = z.object({
  value: z.string().min(1).max(200),
});
