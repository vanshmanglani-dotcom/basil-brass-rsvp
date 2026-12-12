import nodemailer from "nodemailer";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
const normAddr = (a) => { const [u, d] = String(a || "").toLowerCase().trim().split("@"); if (!d) return u || ""; let l = u.split("+")[0]; if (d === "gmail.com" || d === "googlemail.com") l = l.replace(/\./g, ""); return `${l}@${d === "googlemail.com" ? "gmail.com" : d}`; };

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
  const info = await tx().sendMail({ from: `"Basil & Brass Events" <${process.env.GMAIL_USER}>`, replyTo: process.env.GMAIL_USER, to, subject, text });
  return { messageId: info.messageId };
}

// Reads inbox messages that could be guest replies. Cheap first pass on envelopes only (sender + arrival time),
// then downloads full bodies just for messages from known guest addresses that arrived after `since`.
export async function fetchInbox({ senders, since } = {}) {
  if (!mailConfigured()) return [];
  const client = new ImapFlow({ host: "imap.gmail.com", port: 993, secure: true, auth: auth(), logger: false, socketTimeout: 30000 });
  const out = [];
  await client.connect();
  try {
    // Replies can be filtered into Spam by the mail provider, so read both folders.
    for (const box of ["INBOX", "[Gmail]/Spam"]) {
      let lock; try { lock = await client.getMailboxLock(box); } catch { continue; }
      try {
        const day = new Date((since || Date.now() - 86400_000) - 86400_000);
        const uids = (await client.search({ since: day }, { uid: true })) || [];
        const want = [];
        for await (const msg of client.fetch(uids.slice(-500), { envelope: true, internalDate: true }, { uid: true })) {
          const from = (msg.envelope?.from?.[0]?.address || "").toLowerCase();
          const at = msg.internalDate ? +new Date(msg.internalDate) : 0;
          if ((!senders || senders.has(from) || senders.has(normAddr(from))) && (!since || at >= since - 60_000)) want.push(msg.uid);
        }
        if (want.length) {
          for await (const msg of client.fetch(want, { source: true, internalDate: true }, { uid: true })) {
            try {
              const p = await simpleParser(msg.source);
              out.push({ uid: msg.uid, box, id: p.messageId || `${box}-uid-${msg.uid}`, from: (p.from?.value?.[0]?.address || "").toLowerCase(), subject: p.subject || "", text: p.text || (p.html ? String(p.html).replace(/<[^>]+>/g, " ") : ""), date: msg.internalDate ? +new Date(msg.internalDate) : (p.date ? +p.date : Date.now()), auto: !!(p.headers.get("auto-submitted") && p.headers.get("auto-submitted") !== "no") });
            } catch {}
          }
        }
      } finally { lock.release(); }
    }
  } finally { await client.logout().catch(() => {}); }
  return out;
}
