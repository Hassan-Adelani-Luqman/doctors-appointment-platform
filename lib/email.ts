import "server-only";

import { after } from "next/server";

export type Email = {
  to: string;
  subject: string;
  text: string;
};

let warnedDisabled = false;

/**
 * Sends one email through Resend's HTTP API. Without RESEND_API_KEY, emails
 * are skipped, so local development works without an email provider.
 */
export async function sendEmail(email: Email): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;

  if (!apiKey || !from) {
    if (!warnedDisabled) {
      console.info("Email disabled: set RESEND_API_KEY and EMAIL_FROM to send emails.");
      warnedDisabled = true;
    }
    return;
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [email.to],
      subject: email.subject,
      text: email.text,
    }),
  });

  if (!response.ok) {
    throw new Error(`Resend responded ${response.status}: ${await response.text()}`);
  }
}

/**
 * Sends emails after the response has been sent. Failures are logged and
 * never affect the action that queued them.
 */
export function queueEmails(emails: Email[]): void {
  if (emails.length === 0) return;

  after(async () => {
    const results = await Promise.allSettled(emails.map(sendEmail));
    results.forEach((result, i) => {
      if (result.status === "rejected") {
        console.error(`Failed to send "${emails[i].subject}" email:`, result.reason);
      }
    });
  });
}
