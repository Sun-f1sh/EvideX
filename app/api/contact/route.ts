import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { run } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { contactSchema } from "@/lib/validation";

export const runtime = "nodejs";

export const POST = route(async (request) => {
  const ip = clientIp(request);
  const limit = rateLimit(`contact:${ip}`, 4, 3_600_000);
  if (!limit.allowed) {
    throw new ApiError(429, "Too many messages from this address. Please try again later.", "rate_limited");
  }
  if ((process.env.CONTACT_INBOX ?? "1") === "0") {
    throw new ApiError(503, "The contact inbox is disabled on this deployment.", "contact_disabled");
  }

  const body = await parseBody(request, contactSchema);
  const inserted = await run(
    "INSERT INTO contact_messages (name, email, organisation, topic, message) VALUES (?, ?, ?, ?, ?)",
    body.name,
    body.email,
    body.organisation ?? null,
    body.topic,
    body.message
  );

  await audit({
    action: "contact.received",
    entityType: "contact_message",
    entityId: inserted.lastInsertRowid,
    metadata: { topic: body.topic, from: body.email },
    ip,
  });

  return json({ received: true, reference: `EVX-C-${String(inserted.lastInsertRowid).padStart(5, "0")}` }, 201);
});
