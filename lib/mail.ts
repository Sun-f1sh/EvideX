/**
 * Transactional email delivery.
 *
 * Modes:
 *   smtp    — real delivery through the configured SMTP relay (required in production)
 *   console — development only: the message is printed to the server log and the
 *             action URL is returned to the requesting session for testing.
 *
 * Production never falls back to console mode. A missing or invalid SMTP
 * configuration raises a MailConfigError so the API can return an explicit
 * operational error instead of pretending the message was sent.
 */
import nodemailer, { type Transporter } from "nodemailer";

export type MailMode = "console" | "smtp";

export class MailConfigError extends Error {
  readonly code = "mail_not_configured";
  readonly missing: string[];

  constructor(message: string, missing: string[] = []) {
    super(message);
    this.name = "MailConfigError";
    this.missing = missing;
  }
}

export class MailDeliveryError extends Error {
  readonly code = "mail_delivery_failed";
  readonly reason: string;

  constructor(message: string, reason: string) {
    super(message);
    this.name = "MailDeliveryError";
    this.reason = reason;
  }
}

export function isMailConfigError(error: unknown): error is MailConfigError {
  return error instanceof MailConfigError;
}

export function isMailDeliveryError(error: unknown): error is MailDeliveryError {
  return error instanceof MailDeliveryError;
}

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  actionUrl?: string;
  /** Template identifier used in logs; the token itself is never logged. */
  template?: "email_verification" | "password_reset" | "custom";
}

export interface MailResult {
  /** True only when the SMTP server accepted the message. */
  delivered: boolean;
  messageId?: string;
  /** Development-only convenience link. Always absent in production. */
  previewUrl?: string;
  note: string;
}

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  requireTls: boolean;
  user: string | null;
  password: string | null;
  from: string;
  fromName: string;
  appUrl: string | null;
}

export interface MailStatus {
  mode: MailMode;
  configured: boolean;
  production: boolean;
  problems: string[];
}

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const CONSOLE_ENABLED = () => process.env.NODE_ENV !== "production";

export function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

/**
 * Defaults to SMTP in production (so a missing configuration fails loudly) and
 * to console in development (so the flow works without an SMTP account).
 */
export function mailMode(): MailMode {
  const configured = (process.env.MAIL_MODE ?? "").trim().toLowerCase();
  if (configured === "smtp") return "smtp";
  if (configured === "console") return "console";
  return isProduction() ? "smtp" : "console";
}

/** Canonical application origin used to build emailed links. */
export function appBaseUrl(requestUrl?: string): string {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new Error("unsupported protocol");
      }
      return parsed.origin;
    } catch {
      throw new MailConfigError("APP_URL must be an absolute http(s) origin, for example https://evidex.example.com.");
    }
  }
  if (isProduction()) {
    throw new MailConfigError("APP_URL is required in production so emailed links use the canonical origin.");
  }
  if (!requestUrl) throw new MailConfigError("APP_URL is not set and no request origin is available for link generation.");
  return new URL(requestUrl).origin;
}

function requiredVariables(): string[] {
  const missing: string[] = [];
  if (!process.env.SMTP_HOST?.trim()) missing.push("SMTP_HOST");
  if (!process.env.SMTP_FROM?.trim()) missing.push("SMTP_FROM");
  if (!process.env.SMTP_FROM_NAME?.trim()) missing.push("SMTP_FROM_NAME");
  return missing;
}

export function resolveSmtpConfig(): SmtpConfig {
  const missing = requiredVariables();
  const user = process.env.SMTP_USER?.trim() || null;
  const password = process.env.SMTP_PASSWORD ?? "";

  if ((user && !password) || (!user && password)) {
    throw new MailConfigError("SMTP_USER and SMTP_PASSWORD must be set together (or both left empty for an unauthenticated relay).", [
      user ? "SMTP_PASSWORD" : "SMTP_USER",
    ]);
  }

  if (missing.length) {
    throw new MailConfigError(
      `Email delivery is not configured. Missing environment variable${missing.length === 1 ? "" : "s"}: ${missing.join(", ")}.`,
      missing
    );
  }

  const rawPort = process.env.SMTP_PORT?.trim() || "587";
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new MailConfigError("SMTP_PORT must be an integer between 1 and 65535.", ["SMTP_PORT"]);
  }

  const rawSecure = (process.env.SMTP_SECURE ?? "").trim().toLowerCase();
  if (rawSecure && !["true", "false"].includes(rawSecure)) {
    throw new MailConfigError("SMTP_SECURE must be true or false (omit it to infer from the port).", ["SMTP_SECURE"]);
  }
  const secure = rawSecure ? rawSecure === "true" : port === 465;

  const rawRequireTls = (process.env.SMTP_REQUIRE_TLS ?? "").trim().toLowerCase();
  if (rawRequireTls && !["true", "false"].includes(rawRequireTls)) {
    throw new MailConfigError("SMTP_REQUIRE_TLS must be true or false.", ["SMTP_REQUIRE_TLS"]);
  }
  const requireTls = rawRequireTls ? rawRequireTls === "true" : !secure;

  const from = process.env.SMTP_FROM?.trim() ?? "";
  if (!EMAIL_PATTERN.test(from)) {
    throw new MailConfigError("SMTP_FROM must be a single email address, for example no-reply@evidex.example.com.", ["SMTP_FROM"]);
  }

  const fromName = process.env.SMTP_FROM_NAME?.trim() ?? "EvideX";
  if (fromName.length > 120) {
    throw new MailConfigError("SMTP_FROM_NAME must be 120 characters or fewer.", ["SMTP_FROM_NAME"]);
  }

  return {
    host: process.env.SMTP_HOST!.trim(),
    port,
    secure,
    requireTls,
    user,
    password: user ? password : null,
    from,
    fromName,
    appUrl: process.env.APP_URL?.trim() || null,
  };
}

export function mailStatus(): MailStatus {
  const mode = mailMode();
  const production = isProduction();
  if (mode === "console") {
    return {
      mode,
      configured: !production && CONSOLE_ENABLED(),
      production,
      problems: production ? ["Console email delivery is disabled in production. Set MAIL_MODE=smtp."] : [],
    };
  }
  try {
    resolveSmtpConfig();
    return { mode, configured: true, production, problems: [] };
  } catch (error) {
    return {
      mode,
      configured: false,
      production,
      problems: [error instanceof Error ? error.message : "SMTP configuration is invalid."],
    };
  }
}

/** Throws a clear, non-secret configuration error when email cannot be sent. */
export function assertMailConfigured(): void {
  const mode = mailMode();
  if (mode === "console") {
    if (isProduction()) {
      throw new MailConfigError(
        "Console email delivery is disabled in production. Set MAIL_MODE=smtp and configure SMTP_HOST, SMTP_PORT, SMTP_FROM and SMTP_FROM_NAME."
      );
    }
    return;
  }
  resolveSmtpConfig();
}

let cached: { key: string; transport: Transporter } | null = null;

function transportFor(config: SmtpConfig): Transporter {
  const key = [config.host, config.port, config.secure, config.requireTls, config.user ?? "", config.password ?? ""].join("|");
  if (cached?.key === key) return cached.transport;

  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    requireTLS: config.secure ? false : config.requireTls,
    auth: config.user ? { user: config.user, pass: config.password ?? "" } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    tls: { minVersion: "TLSv1.2" },
  });
  cached = { key, transport };
  return transport;
}

/** Test/shutdown hook: drop the cached SMTP transport. */
export function resetMailTransport(): void {
  cached = null;
}

function redactEmail(address: string): string {
  const [local, domain] = address.split("@");
  if (!domain) return "***";
  return `${local.slice(0, 1)}***@${domain}`;
}

function safeSmtpReason(error: unknown): string {
  const code = (error as { code?: unknown }).code;
  const responseCode = (error as { responseCode?: unknown }).responseCode;
  if (typeof code === "string" && /^[A-Z0-9_-]{2,40}$/i.test(code)) return code;
  if (typeof responseCode === "number") return `smtp_${responseCode}`;
  return "smtp_error";
}

/**
 * Delivers one transactional message. Never returns a successful result for a
 * failed SMTP transaction, and never includes credentials or tokens in logs.
 */
export async function deliverMail(message: MailMessage): Promise<MailResult> {
  const mode = mailMode();
  const template = message.template ?? "custom";

  if (mode === "console") {
    if (isProduction()) {
      throw new MailConfigError(
        "Console email delivery is disabled in production. Set MAIL_MODE=smtp and configure the SMTP environment variables."
      );
    }
    console.info(
      `[evidex][mail][development] template=${template} to=${redactEmail(message.to)} subject=${JSON.stringify(message.subject)}${
        message.actionUrl ? ` link=${message.actionUrl}` : ""
      }`
    );
    return {
      delivered: false,
      previewUrl: message.actionUrl,
      note: "Development email mode: the message was written to the server log and its link is returned here for testing. Configure SMTP to deliver real email.",
    };
  }

  const config = resolveSmtpConfig();
  const transport = transportFor(config);
  try {
    const info = await transport.sendMail({
      from: { name: config.fromName, address: config.from },
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
    console.info(`[evidex][mail] delivered template=${template} to=${redactEmail(message.to)}`);
    return {
      delivered: true,
      messageId: info.messageId,
      note: "The message was accepted by the configured SMTP server.",
    };
  } catch (error) {
    const reason = safeSmtpReason(error);
    console.error(`[evidex][mail] delivery failed template=${template} to=${redactEmail(message.to)} reason=${reason}`);
    throw new MailDeliveryError(
      "The email could not be delivered by the configured SMTP server. Check SMTP_HOST, SMTP_PORT, SMTP_SECURE and the credentials.",
      reason
    );
  }
}

/**
 * API-safe view of a delivery result. The preview link exists only in
 * development console mode and is stripped unconditionally in production.
 */
export function clientMailFields(result: MailResult): { sent: boolean; note: string; previewUrl?: string } {
  if (isProduction()) return { sent: result.delivered, note: result.note };
  return { sent: result.delivered, note: result.note, previewUrl: result.previewUrl };
}
