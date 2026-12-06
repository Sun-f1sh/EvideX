/**
 * Transactional email surface.
 *
 * No SMTP transport is bundled with this deployment. Verification and reset
 * messages are written to the server log (MAIL_MODE=console) so an operator can
 * complete the flow, and the link is returned to the requesting session only
 * outside production so the flow can be tested locally. Production deployments
 * must connect an SMTP relay before relying on email verification.
 */
export type MailMode = "console" | "smtp";

export function mailMode(): MailMode {
  return process.env.MAIL_MODE === "smtp" ? "smtp" : "console";
}

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  actionUrl?: string;
}

export function deliverMail(message: MailMessage): { delivered: boolean; previewUrl?: string; note: string } {
  const mode = mailMode();
  if (mode === "smtp") {
    console.info(`[evidex][mail] SMTP transport is not configured; message to ${message.to} was not delivered.`);
    return {
      delivered: false,
      note: "An SMTP transport is not configured in this deployment, so the message could not be delivered.",
    };
  }

  console.info(
    `[evidex][mail] to=${message.to} subject=${JSON.stringify(message.subject)}${message.actionUrl ? ` link=${message.actionUrl}` : ""}`
  );
  return {
    delivered: false,
    previewUrl: process.env.NODE_ENV === "production" ? undefined : message.actionUrl,
    note:
      process.env.NODE_ENV === "production"
        ? "Email delivery is not configured. Contact an administrator to complete verification."
        : "Development mail mode: the link is printed in the server log and returned here for testing.",
  };
}
