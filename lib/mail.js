import nodemailer from "nodemailer";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";

// The app password may be stored as GMAIL_APP_PASSWORD (preferred) or under the legacy key "aimidterm".
const appPassword = () => process.env.GMAIL_APP_PASSWORD || process.env.aimidterm || process.env.AIMIDTERM || "";
export const mailConfigured = () => !!(process.env.GMAIL_USER && appPassword());
const auth = () => ({ user: process.env.GMAIL_USER, pass: String(appPassword()).replace(/\s+/g, "") });
let _tx;
const tx = () => (_tx ||= nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, pool: true, maxConnections: 4, auth: auth() }));

// Sends an email. Without credentials the app runs in simulation mode: emails are only recorded in the outbox.
export async function sendMail({ to, subject, text }) {
  if (!to) throw new Error("no recipient");
  if (!mailConfigured()) return { simulated: true };
  const info = await tx().sendMail({ from: `"Basil & Brass Events" <${process.env.GMAIL_USER}>`, to, subject, text });
  return { messageId: info.messageId };
}

// Reads recent inbox messages (last 2 days) and returns them parsed; caller de-duplicates by messageId.
export async function fetchInbox() {
  if (!mailConfigured()) return [];
  const client = new ImapFlow({ host: "imap.gmail.com", port: 993, secure: true, auth: auth(), logger: false, socketTimeout: 30000 });
  const out = [];
  await client.connect();
  const lock = await client.getMailboxLock("INBOX");
  try {
    const since = new Date(Date.now() - 2 * 86400_000);
    const uids = await client.search({ since }, { uid: true });
    if (uids && uids.length) {
      for await (const msg of client.fetch(uids.slice(-200), { source: true, envelope: true, internalDate: true }, { uid: true })) {
        try {
          const p = await simpleParser(msg.source);
          out.push({ uid: msg.uid, id: p.messageId || `uid-${msg.uid}`, from: (p.from?.value?.[0]?.address || "").toLowerCase(), subject: p.subject || "", text: p.text || (p.html ? String(p.html).replace(/<[^>]+>/g, " ") : ""), date: msg.internalDate ? +new Date(msg.internalDate) : (p.date ? +p.date : Date.now()), auto: !!(p.headers.get("auto-submitted") && p.headers.get("auto-submitted") !== "no") });
        } catch {}
      }
    }
  } finally { lock.release(); await client.logout().catch(() => {}); }
  return out;
}
