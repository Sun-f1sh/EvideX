/**
 * Transactional email templates.
 *
 * Every template returns both a plain-text and an HTML body. Only the action
 * URL carries the single-use token; tokens are never placed in subjects or in
 * log lines produced by the mail module.
 */

export interface TemplateMessage {
  subject: string;
  text: string;
  html: string;
}

const BRAND = {
  ink: "#1F2A24",
  body: "#4A534D",
  muted: "#7C837D",
  parchment: "#FBF8F1",
  sand: "#E6DFD1",
  gold: "#B49353",
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function greeting(name?: string | null): string {
  const trimmed = name?.trim();
  return trimmed ? `Hello ${trimmed},` : "Hello,";
}

function heading(title: string): string {
  return `<h1 style="margin:0 0 16px;font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:1.25;color:${BRAND.ink};font-weight:400;">${escapeHtml(
    title
  )}</h1>`;
}

function paragraph(text: string): string {
  return `<p style="margin:0 0 14px;font-family:Helvetica,Arial,sans-serif;font-size:14px;line-height:1.65;color:${BRAND.body};">${escapeHtml(
    text
  )}</p>`;
}

function actionButton(label: string, url: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0;"><tr><td style="border-radius:4px;background:${BRAND.ink};"><a href="${escapeHtml(
    url
  )}" style="display:inline-block;padding:12px 20px;font-family:Helvetica,Arial,sans-serif;font-size:13px;font-weight:600;line-height:1;color:#FFFFFF;text-decoration:none;">${escapeHtml(
    label
  )}</a></td></tr></table>`;
}

function fallbackUrl(url: string): string {
  return `<p style="margin:0 0 14px;font-family:Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:${BRAND.muted};">If the button does not work, copy this link into your browser:<br /><span style="word-break:break-all;color:${BRAND.body};">${escapeHtml(
    url
  )}</span></p>`;
}

function layout(bodyHtml: string, footerHtml: string): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <meta name="color-scheme" content="light" />
    <title>EvideX</title>
  </head>
  <body style="margin:0;padding:0;background:${BRAND.parchment};">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.parchment};padding:28px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border:1px solid ${BRAND.sand};border-radius:6px;">
            <tr>
              <td style="padding:26px 28px 6px;">
                <p style="margin:0 0 22px;font-family:Georgia,'Times New Roman',serif;font-size:18px;letter-spacing:0.02em;color:${BRAND.ink};">EvideX</p>
                ${bodyHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:18px 28px 26px;border-top:1px solid ${BRAND.sand};">
                ${footerHtml}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function footer(...lines: string[]): string {
  return lines
    .map(
      (line) =>
        `<p style="margin:0 0 6px;font-family:Helvetica,Arial,sans-serif;font-size:11px;line-height:1.6;color:${BRAND.muted};">${escapeHtml(
          line
        )}</p>`
    )
    .join("");
}

export function verificationEmail(input: {
  name?: string | null;
  actionUrl: string;
  expiresInHours: number;
}): TemplateMessage {
  const expiry = `${input.expiresInHours} hour${input.expiresInHours === 1 ? "" : "s"}`;
  const subject = "Verify your EvideX email address";
  const text = [
    greeting(input.name),
    "",
    "Confirm this email address to finish setting up your EvideX account.",
    "",
    input.actionUrl,
    "",
    `This link expires in ${expiry} and can be used once.`,
    "If you did not create an EvideX account, ignore this email.",
    "",
    "EvideX — medicine verification and regulatory intelligence",
  ].join("\n");

  const html = layout(
    [
      heading("Verify your email address"),
      paragraph(greeting(input.name)),
      paragraph("Confirm this email address to finish setting up your EvideX account. Verification records the address on your account; it does not change the evidence rules applied to any verification."),
      actionButton("Verify email address", input.actionUrl),
      fallbackUrl(input.actionUrl),
      paragraph(`This link expires in ${expiry} and can be used once.`),
    ].join(""),
    footer(
      "If you did not create an EvideX account, you can ignore this email.",
      "EvideX does not certify authenticity and does not replace laboratory testing."
    )
  );

  return { subject, text, html };
}

export function passwordResetEmail(input: {
  name?: string | null;
  actionUrl: string;
  expiresInMinutes: number;
}): TemplateMessage {
  const expiry = `${input.expiresInMinutes} minute${input.expiresInMinutes === 1 ? "" : "s"}`;
  const subject = "Reset your EvideX password";
  const text = [
    greeting(input.name),
    "",
    "A password reset was requested for your EvideX account.",
    "",
    input.actionUrl,
    "",
    `This link expires in ${expiry} and can be used once.`,
    "All existing sessions are revoked when the password is changed.",
    "If you did not request this, no action is required and your password stays unchanged.",
    "",
    "EvideX",
  ].join("\n");

  const html = layout(
    [
      heading("Reset your password"),
      paragraph(greeting(input.name)),
      paragraph("A password reset was requested for your EvideX account. Choose a new password using the button below."),
      actionButton("Choose a new password", input.actionUrl),
      fallbackUrl(input.actionUrl),
      paragraph(`This link expires in ${expiry} and can be used once. All existing sessions are revoked when the password is changed.`),
    ].join(""),
    footer(
      "If you did not request a reset, no action is required and your password stays unchanged.",
      "EvideX will never ask for your password by email."
    )
  );

  return { subject, text, html };
}
