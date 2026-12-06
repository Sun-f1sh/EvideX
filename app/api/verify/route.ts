import { clientIp, json, parseBody, route } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { verificationSchema } from "@/lib/validation";
import { executeVerification } from "@/lib/verification/service";

export const runtime = "nodejs";

export const POST = route(async (request) => {
  const user = await requirePermission("verification.create");
  const limit = rateLimit(`verify:${user.id}`, 30, 60_000);
  if (!limit.allowed) {
    throw new ApiError(429, "Verification rate limit reached. Wait a moment and retry.", "rate_limited");
  }

  const body = await parseBody(request, verificationSchema);
  const values = Object.entries(body).filter(([key]) => !["source", "scanId"].includes(key));
  if (values.every(([, value]) => value === undefined || value === null || value === "")) {
    throw new ApiError(422, "Provide at least a medicine name or a batch number.", "empty_submission");
  }

  const input = {
    name: body.name,
    brand: body.brand,
    batchNumber: body.batchNumber,
    manufacturer: body.manufacturer,
    manufacturedOn: body.manufacturedOn,
    expiresOn: body.expiresOn,
    licenceNumber: body.licenceNumber,
    composition: body.composition,
    strength: body.strength,
    dosageForm: body.dosageForm,
  };

  const outcome = await executeVerification({
    user,
    input,
    ip: clientIp(request),
    source: body.source ?? "manual",
    scanId: body.scanId ?? null,
  });

  return json(outcome, 201);
});
