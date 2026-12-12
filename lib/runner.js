import { dueActions, commit, applyReply, createRun, validationEmail } from "./engine.js";
import { parseReply } from "./parse.js";
import { sendMail, fetchInbox, mailConfigured } from "./mail.js";
import * as db from "./db.js";
import { parseWorkbook, isEmail } from "./validate.js";
import { randomUUID } from "node:crypto";
import { withLock } from "./http.js";

async function sendOne(run, a, now) {
  try { const info = await sendMail(a); commit(run, a, now); if (info?.messageId) run.outbox[run.outbox.length - 1].messageId = info.messageId; return true; }
  catch (e) { (run.errors ||= []).push({ at: now, kind: a.kind, to: a.to, error: String(e.message || e).slice(0, 200) }); run.errors = run.errors.slice(-50); return false; }
}
async function sendAll(run, actions, now) {
  // Guest emails go out in parallel batches; host emails (escalations before the final report) go in order.
  const guestMail = actions.filter((a) => ["invite", "reminder", "clarify", "waitlist"].includes(a.kind));
  for (let i = 0; i < guestMail.length; i += 8) await Promise.all(guestMail.slice(i, i + 8).map((a) => sendOne(run, a, now)));
  let escalationsOk = true;
  for (const a of actions.filter((a) => a.kind === "escalation")) escalationsOk = (await sendOne(run, a, now)) && escalationsOk;
  for (const a of actions.filter((a) => a.kind === "final")) if (escalationsOk) await sendOne(run, a, now);
}

export async function advance(run, now = Date.now()) {
  // Loop because closing the window produces escalation/waitlist/final in one pass.
  await sendAll(run, dueActions(run, now), now);
  run.done = run.finalSent && dueActions(run, now).length === 0;
}

export async function handleUpload(buffer, filename) {
  const parsed = await parseWorkbook(buffer, filename);
  if (!parsed.ok) {
    let hostNotified = false;
    if (parsed.event?.host_email && isEmail(parsed.event.host_email)) {
      try { const r = await sendMail(validationEmail(parsed.event, parsed.errors, filename)); hostNotified = !r?.simulated; } catch {}
    }
    return { ok: false, errors: parsed.errors, hostNotified, message: "The file is invalid. Nothing was sent to guests." + (hostNotified ? " The host has been emailed the problems." : "") };
  }
  const run = await withLock(async () => {
    const now = Date.now();
    const run = createRun(parsed, now, randomUUID());
    run.mode = mailConfigured() ? "email" : "simulation";
    await db.insertRun(run);
    await advance(run, now);
    await db.saveRun(run);
    return run;
  });
  return { ok: true, runId: run.runId, event: run.event, guests: run.guests.length, mode: run.mode, closesAt: new Date(run.closesAt).toISOString(), invitesSent: run.outbox.filter((o) => o.kind === "invite").length };
}

// Apply one inbound guest reply (from email or the simulation API).
export async function ingestReply(run, guestId, text, now = Date.now()) {
  const g = run.guests.find((x) => x.guest_id === guestId);
  if (!g) return { ok: false, error: "unknown guest" };
  const parsed = await parseReply(text);
  const actions = applyReply(run, guestId, text, parsed, now);
  await sendAll(run, actions, now);
  return { ok: true, parsed, status: g.status };
}

// Address normalisation: case-insensitive, ignores +tags, and ignores dots for gmail.com.
export const normAddr = (a) => { const [u, d] = String(a || "").toLowerCase().trim().split("@"); if (!d) return u || ""; let l = u.split("+")[0]; if (d === "gmail.com" || d === "googlemail.com") l = l.replace(/\./g, ""); return `${l}@${d === "googlemail.com" ? "gmail.com" : d}`; };
// Which guest sent this message: the "Ref: EV/Gxxx" line quoted from our email wins, then exact address, then normalised address.
function findGuest(run, msg) {
  const same = (g) => normAddr(g.email) === normAddr(msg.from);
  // 1) guest reference in the subject ("(ref G002)") or in the quoted email ("Ref: EV-01/G002")
  const ids = [msg.subject.match(/\(ref\s+([^)\s]+)\)/i)?.[1], (() => { const m = msg.text.match(/Ref:\s*([^\s/]+)\/([^\s>]+)/i); return m && m[1].toUpperCase() === String(run.event.event_id).toUpperCase() ? m[2] : null; })()].filter(Boolean);
  for (const id of ids) { const g = run.guests.find((x) => x.guest_id.toUpperCase() === String(id).toUpperCase()); if (g && same(g)) return g; }
  // 2) exact address, then normalised address; if several guests share it, prefer one still waiting for an answer
  let c = run.guests.filter((x) => x.email === msg.from); if (!c.length) c = run.guests.filter(same);
  if (c.length <= 1) return c[0] || null;
  return c.find((g) => g.status === "UNCLEAR") || c.find((g) => g.status === "PENDING") || c[0];
}
function matchRun(runs, msg) {
  const tagM = msg.subject.match(/\[([^\]\s]+)\]/g)?.map((t) => t.slice(1, -1).toUpperCase()) || [];
  const refM = (msg.text.match(/Ref:\s*([^\s/]+)\/([^\s]+)/i) || []);
  const cands = runs.filter((r) => findGuest(r, msg));
  const byTag = cands.filter((r) => tagM.includes(String(r.event.event_id).toUpperCase()) || (refM[1] && refM[1].toUpperCase() === String(r.event.event_id).toUpperCase()));
  const pool = byTag.length ? byTag : cands;
  return pool.sort((a, b) => b.startedAt - a.startedAt)[0]; // newest run wins
}

export async function tick() {
  const owner = randomUUID();
  if (!(await db.lock("tick", owner, 120))) return { skipped: "busy" };
  const summary = { replies: 0, runs: 0, errors: [], startedAt: Date.now(), inbox: { fetched: 0, auto: 0, ours: 0, selfNew: 0, dup: 0, noRun: 0, old: 0, noGuest: 0 } };
  try {
    const runs = await db.activeRuns();
    const dirty = new Set();
    if (mailConfigured() && runs.length) {
      let msgs = [];
      const self = String(process.env.GMAIL_USER || "").toLowerCase();
      const sentIds = new Set(runs.flatMap((r) => r.outbox.map((o) => o.messageId).filter(Boolean)));
      try { msgs = await fetchInbox({ senders: new Set(runs.flatMap((r) => r.guests.flatMap((g) => [g.email, normAddr(g.email)]))), since: Math.min(...runs.map((r) => r.startedAt)), tags: [...new Set(runs.map((r) => String(r.event.event_id)))] }); } catch (e) { summary.errors.push("inbox: " + e.message); }
      for (const m of msgs.sort((a, b) => a.date - b.date)) {
        // Never treat our own outgoing emails as replies (they can land in our inbox when a guest address is an alias of ours).
        const st = summary.inbox; st.fetched++;
        if (m.auto || /mailer-daemon|postmaster|no-?reply/i.test(m.from)) { st.auto++; continue; }
        if (sentIds.has(m.id)) { st.ours++; continue; }
        if (m.from === self && !/^\s*(re|aw|sv)\s*:/i.test(m.subject)) { st.selfNew++; continue; }
        const run = matchRun(runs, m);
        if (!run) { st.noRun++; continue; }
        if (m.date < run.startedAt - 60_000) { st.old++; continue; }
        const g = findGuest(run, m); if (!g) { st.noGuest++; continue; }
        if (!(await db.markSeen(m.id))) { st.dup++; continue; }
        run.inbox.push({ at: Date.now(), from: m.from, subject: m.subject, guestId: g.guest_id });
        await ingestReply(run, g.guest_id, m.text, Math.min(Date.now(), Math.max(m.date, run.startedAt)));
        dirty.add(run); summary.replies++;
      }
    }
    const now = Date.now();
    for (const run of runs) {
      const before = run.outbox.length;
      await advance(run, now);
      if (run.outbox.length !== before || run.errors?.length) dirty.add(run);
    }
    for (const run of dirty) { try { await db.saveRun(run); summary.runs++; } catch (e) { summary.errors.push(e.message); } }
    summary.active = runs.filter((r) => !r.finalSent).length;
    summary.ms = Date.now() - summary.startedAt;
  } finally { await db.unlock("tick", owner); }
  return summary;
}
