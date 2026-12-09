// Plain SMTP, so any provider works: Resend (smtps://resend:re_…@smtp.resend.com:465), Postmark, SES, Mailpit locally.
import nodemailer from "nodemailer";

const transport = process.env.SMTP_URL ? nodemailer.createTransport(process.env.SMTP_URL) : null;
// Default sender: keys@ the instance's own domain, so replies and bounces never go to somebody else.
const from = process.env.MAIL_FROM ?? `LemonKeys <keys@${URL.parse(process.env.APP_URL ?? "")?.hostname || "localhost"}>`;

type Mail = { to: string; subject: string; text: string; fromName?: string | null; replyTo?: string | null };

// Returns false when no SMTP server is configured; throws when sending fails.
export async function sendMail({ to, subject, text, fromName, replyTo }: Mail) {
  if (!transport) {
    console.warn(`SMTP_URL not set, email not sent: ${subject}`);
    return false;
  }
  const address = from.match(/<(.+)>/)?.[1] ?? from;
  await transport.sendMail({
    from: fromName ? { name: fromName, address } : from,
    to,
    replyTo: replyTo ?? undefined,
    subject,
    text,
  });
  return true;
}
