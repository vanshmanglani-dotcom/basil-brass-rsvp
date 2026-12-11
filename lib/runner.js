import { dueActions, commit, applyReply, createRun, validationEmail } from "./engine.js";
import { parseReply } from "./parse.js";
import { sendMail, fetchInbox, mailConfigured } from "./mail.js";
import * as db from "./db.js";
import { parseWorkbook, isEmail } from "./validate.js";
import { randomUUID } from "node:crypto";
import { withLock } from "./http.js";

async function sendOne(run, a, now) {
  try { await sendMail(a); commit(run, a, now); return true; }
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

function matchRun(runs, msg) {
  const tagM = msg.subject.match(/\[([^\]\s]+)\]/g)?.map((t) => t.slice(1, -1).toUpperCase()) || [];
  const refM = (msg.text.match(/Ref:\s*([^\s/]+)\/([^\s]+)/i) || []);
  const cands = runs.filter((r) => r.guests.some((g) => g.email === msg.from));
  const byTag = cands.filter((r) => tagM.includes(String(r.event.event_id).toUpperCase()) || (refM[1] && refM[1].toUpperCase() === String(r.event.event_id).toUpperCase()));
  const pool = byTag.length ? byTag : cands;
  return pool.sort((a, b) => b.startedAt - a.startedAt)[0]; // newest run wins
}

export async function tick() {
  const owner = randomUUID();
  if (!(await db.lock("tick", owner, 120))) return { skipped: "busy" };
  const summary = { replies: 0, runs: 0, errors: [] };
  try {
    const runs = await db.activeRuns();
    const dirty = new Set();
    if (mailConfigured() && runs.length) {
      let msgs = [];
      try { msgs = await fetchInbox({ senders: new Set(runs.flatMap((r) => r.guests.map((g) => g.email))), since: Math.min(...runs.map((r) => r.startedAt)) }); } catch (e) { summary.errors.push("inbox: " + e.message); }
      for (const m of msgs.sort((a, b) => a.date - b.date)) {
        if (m.auto || /mailer-daemon|postmaster|no-?reply/i.test(m.from) || m.from === String(process.env.GMAIL_USER).toLowerCase()) continue;
        if (!(await db.markSeen(m.id))) continue;
        const run = matchRun(runs, m);
        if (!run || m.date < run.startedAt - 60_000) continue;
        const g = run.guests.find((x) => x.guest_id && x.email === m.from);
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
  } finally { await db.unlock("tick", owner); }
  return summary;
}
