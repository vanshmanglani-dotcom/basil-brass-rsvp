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

// Reads possible guest replies. Uses Gmail's own server-side search (X-GM-RAW) so only messages from guest
// addresses or carrying an event tag are fetched, in the Inbox and Spam. Bounded by a hard timeout.
export async function fetchInbox({ senders, since, tags = [] } = {}) {
  if (!mailConfigured()) return [];
  const client = new ImapFlow({ host: "imap.gmail.com", port: 993, secure: true, auth: auth(), logger: false, socketTimeout: 20000 });
  const out = [], seen = new Set();
  const addrs = [...new Set([...(senders || [])].filter(Boolean))];
  const queries = [];
  for (let i = 0; i < addrs.length; i += 20) queries.push("newer_than:2d {" + addrs.slice(i, i + 20).map((a) => `from:${a}`).join(" ") + "}");
  for (let i = 0; i < tags.length; i += 20) queries.push("newer_than:2d {" + tags.slice(i, i + 20).map((t) => `subject:"[${t}]"`).join(" ") + "}");
  const work = (async () => {
    await client.connect();
    try {
      for (const box of ["INBOX", "[Gmail]/Spam"]) {
        let lock; try { lock = await client.getMailboxLock(box); } catch { continue; }
        try {
          const uids = new Set();
          for (const q of queries) for (const u of (await client.search({ gmailraw: q }, { uid: true })) || []) uids.add(u);
          const list = [...uids].slice(-300);
          if (!list.length) continue;
          for await (const msg of client.fetch(list, { source: true, internalDate: true }, { uid: true })) {
            const at = msg.internalDate ? +new Date(msg.internalDate) : Date.now();
            if (since && at < since - 60_000) continue;
            try {
              const p = await simpleParser(msg.source);
              const id = p.messageId || `${box}-uid-${msg.uid}`; if (seen.has(id)) continue; seen.add(id);
              out.push({ uid: msg.uid, box, id, from: (p.from?.value?.[0]?.address || "").toLowerCase(), subject: p.subject || "", text: p.text || String(p.html || ""), date: at, auto: !!(p.headers.get("auto-submitted") && p.headers.get("auto-submitted") !== "no") });
            } catch {}
          }
        } finally { lock.release(); }
      }
    } finally { await client.logout().catch(() => {}); }
  })();
  await Promise.race([work, new Promise((_, rej) => setTimeout(() => rej(new Error("inbox check timed out")), 45_000))]);
  return out;
}
