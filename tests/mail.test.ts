import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createTransport: vi.fn(),
  sendMail: vi.fn(),
}));

vi.mock("nodemailer", () => ({
  default: { createTransport: mocks.createTransport },
  createTransport: mocks.createTransport,
}));

const {
  MailConfigError,
  MailDeliveryError,
  assertMailConfigured,
  clientMailFields,
  deliverMail,
  mailMode,
  mailStatus,
  resetMailTransport,
  resolveSmtpConfig,
} = await import("../lib/mail");
const { passwordResetEmail, verificationEmail } = await import("../lib/mail-templates");

const MANAGED = [
  "NODE_ENV",
  "MAIL_MODE",
  "APP_URL",
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_SECURE",
  "SMTP_REQUIRE_TLS",
  "SMTP_USER",
  "SMTP_PASSWORD",
  "SMTP_FROM",
  "SMTP_FROM_NAME",
] as const;

const saved = new Map<string, string | undefined>();

function setEnv(values: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function smtpProductionEnv(overrides: Record<string, string | undefined> = {}) {
  setEnv({
    NODE_ENV: "production",
    MAIL_MODE: "smtp",
    APP_URL: "https://evidex.example.com",
    SMTP_HOST: "smtp.example.com",
    SMTP_PORT: "587",
    SMTP_SECURE: "false",
    SMTP_REQUIRE_TLS: "true",
    SMTP_USER: "mailer",
    SMTP_PASSWORD: "super-secret-password",
    SMTP_FROM: "no-reply@evidex.example.com",
    SMTP_FROM_NAME: "EvideX",
    ...overrides,
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
  for (const key of MANAGED) if (!saved.has(key)) saved.set(key, process.env[key]);
  for (const key of MANAGED) delete process.env[key];
  mocks.createTransport.mockReset();
  mocks.sendMail.mockReset();
  mocks.createTransport.mockReturnValue({ sendMail: mocks.sendMail });
  resetMailTransport();
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterAll(() => {
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  vi.restoreAllMocks();
});

describe("mail configuration", () => {
  it("requires DATABASE-like explicit SMTP settings in production", () => {
    setEnv({ NODE_ENV: "production", MAIL_MODE: "smtp", SMTP_PORT: "587" });
    expect(() => resolveSmtpConfig()).toThrow(MailConfigError);
    expect(() => assertMailConfigured()).toThrow(/SMTP_HOST/);
    const status = mailStatus();
    expect(status.configured).toBe(false);
    expect(status.problems.join(" ")).toMatch(/SMTP_HOST/);
    expect(mocks.createTransport).not.toHaveBeenCalled();
  });

  it("accepts port 587 with STARTTLS and infers secure settings", () => {
    smtpProductionEnv({ SMTP_SECURE: undefined, SMTP_REQUIRE_TLS: undefined });
    const config = resolveSmtpConfig();
    expect(config.port).toBe(587);
    expect(config.secure).toBe(false);
    expect(config.requireTls).toBe(true);
    expect(config.from).toBe("no-reply@evidex.example.com");
    expect(mailStatus().configured).toBe(true);
  });

  it("infers implicit TLS for port 465", () => {
    smtpProductionEnv({ SMTP_PORT: "465", SMTP_SECURE: undefined, SMTP_REQUIRE_TLS: undefined });
    const config = resolveSmtpConfig();
    expect(config.secure).toBe(true);
    expect(config.requireTls).toBe(false);
  });

  it("rejects an incomplete credential pair and invalid values", () => {
    smtpProductionEnv({ SMTP_PASSWORD: "" });
    expect(() => resolveSmtpConfig()).toThrow(/SMTP_USER and SMTP_PASSWORD/);
    smtpProductionEnv({ SMTP_PORT: "not-a-port" });
    expect(() => resolveSmtpConfig()).toThrow(/SMTP_PORT/);
    smtpProductionEnv({ SMTP_FROM: "not-an-address" });
    expect(() => resolveSmtpConfig()).toThrow(/SMTP_FROM/);
    smtpProductionEnv({ SMTP_SECURE: "maybe" });
    expect(() => resolveSmtpConfig()).toThrow(/SMTP_SECURE/);
  });

  it("never enables console mode in production", () => {
    setEnv({ NODE_ENV: "production", MAIL_MODE: "console", APP_URL: "https://evidex.example.com" });
    expect(mailMode()).toBe("console");
    expect(() => assertMailConfigured()).toThrow(/disabled in production/);
    expect(mailStatus().configured).toBe(false);
  });
});

describe("SMTP delivery", () => {
  it("delivers verification email through the configured transport", async () => {
    smtpProductionEnv();
    mocks.sendMail.mockResolvedValue({ messageId: "<message-1@example.com>" });
    const template = verificationEmail({
      name: "Ada",
      actionUrl: "https://evidex.example.com/verify-email?token=token-value",
      expiresInHours: 24,
    });

    const result = await deliverMail({
      to: "ada@example.com",
      subject: template.subject,
      text: template.text,
      html: template.html,
      actionUrl: "https://evidex.example.com/verify-email?token=token-value",
      template: "email_verification",
    });

    expect(result.delivered).toBe(true);
    expect(result.messageId).toBe("<message-1@example.com>");
    expect(mocks.createTransport).toHaveBeenCalledTimes(1);
    const transportOptions = mocks.createTransport.mock.calls[0][0];
    expect(transportOptions).toMatchObject({
      host: "smtp.example.com",
      port: 587,
      secure: false,
      requireTLS: true,
      auth: { user: "mailer", pass: "super-secret-password" },
    });
    const message = mocks.sendMail.mock.calls[0][0];
    expect(message.from).toEqual({ name: "EvideX", address: "no-reply@evidex.example.com" });
    expect(message.to).toBe("ada@example.com");
    expect(message.text).toContain("verify-email?token=token-value");
    expect(message.html).toContain("Verify email address");
    // Production responses never include the token link.
    expect(clientMailFields(result)).toEqual({
      sent: true,
      note: "The message was accepted by the configured SMTP server.",
    });
  });

  it("reports an SMTP failure without claiming delivery or leaking secrets", async () => {
    smtpProductionEnv();
    mocks.sendMail.mockRejectedValue(Object.assign(new Error("Invalid login"), { code: "EAUTH" }));

    await expect(
      deliverMail({
        to: "ada@example.com",
        subject: "Reset your EvideX password",
        text: "body",
        actionUrl: "https://evidex.example.com/reset-password?token=reset-token-value",
        template: "password_reset",
      })
    ).rejects.toBeInstanceOf(MailDeliveryError);

    const errorLogs = vi.mocked(console.error).mock.calls.flat().join(" ");
    const infoLogs = vi.mocked(console.info).mock.calls.flat().join(" ");
    expect(errorLogs).toContain("EAUTH");
    expect(errorLogs).not.toContain("super-secret-password");
    expect(errorLogs).not.toContain("reset-token-value");
    expect(infoLogs).not.toContain("reset-token-value");
    expect(infoLogs).not.toContain("super-secret-password");
  });

  it("reuses the transport for repeated messages", async () => {
    smtpProductionEnv();
    mocks.sendMail.mockResolvedValue({ messageId: "<one>" });
    await deliverMail({ to: "a@example.com", subject: "One", text: "one" });
    await deliverMail({ to: "b@example.com", subject: "Two", text: "two" });
    expect(mocks.createTransport).toHaveBeenCalledTimes(1);
    expect(mocks.sendMail).toHaveBeenCalledTimes(2);
  });
});

describe("development console mode", () => {
  it("returns the action URL only outside production", async () => {
    setEnv({ NODE_ENV: "development", MAIL_MODE: "console", APP_URL: "http://127.0.0.1:3000" });
    const result = await deliverMail({
      to: "dev@example.com",
      subject: "Verify",
      text: "body",
      actionUrl: "http://127.0.0.1:3000/verify-email?token=dev-token",
      template: "email_verification",
    });
    expect(result.delivered).toBe(false);
    expect(result.previewUrl).toBe("http://127.0.0.1:3000/verify-email?token=dev-token");
    expect(clientMailFields(result).previewUrl).toBe("http://127.0.0.1:3000/verify-email?token=dev-token");
    expect(vi.mocked(console.info).mock.calls.flat().join(" ")).toContain("development");
    expect(mocks.createTransport).not.toHaveBeenCalled();
  });

  it("strips the preview link from a production response", () => {
    setEnv({ NODE_ENV: "production" });
    const fields = clientMailFields({ delivered: true, note: "ok", previewUrl: "https://example.com/secret-token" });
    expect(fields).toEqual({ sent: true, note: "ok" });
    expect(fields.previewUrl).toBeUndefined();
  });
});

describe("email templates", () => {
  it("builds password reset text and HTML with escaped user content", () => {
    const template = passwordResetEmail({
      name: "<script>alert(1)</script>",
      actionUrl: "https://evidex.example.com/reset-password?token=abc",
      expiresInMinutes: 60,
    });
    expect(template.subject).toBe("Reset your EvideX password");
    expect(template.text).toContain("expires in 60 minutes");
    expect(template.text).toContain("reset-password?token=abc");
    expect(template.html).not.toContain("<script>alert(1)</script>");
    expect(template.html).toContain("&lt;script&gt;");
    expect(template.html).toContain("https://evidex.example.com/reset-password?token=abc");
  });

  it("states the verification link lifetime and single use", () => {
    const template = verificationEmail({
      name: "Ada",
      actionUrl: "https://evidex.example.com/verify-email?token=abc",
      expiresInHours: 24,
    });
    expect(template.text).toContain("expires in 24 hours");
    expect(template.text).toMatch(/used once/i);
    expect(template.html).toContain("Verify email address");
  });
});
