// Pure RSVP state machine. No I/O: every function takes `now` (ms) and returns email actions.
// The caller sends each action and then calls commit(run, action, now) so state only changes after a successful send.
export const MAX_REMINDERS = 2;
const MIN = 60_000;

export function createRun({ event, guests }, now, runId) {
  return {
    runId, event, startedAt: now, closesAt: now + event.rsvp_window_minutes * MIN, closed: false, finalSent: false,
    guests: guests.map((g, i) => ({ ...g, order: i, status: "PENDING", plusOnes: 0, dietary: [], stopEmails: false,
      invitedAt: null, lastContactAt: null, reminders: 0, clarifySent: false, decidedAt: null, replies: [], final: null, waitlistNotified: false, escalated: false })),
    outbox: [], inbox: [], report: null,
  };
}

const tag = (run) => `[${run.event.event_id}]`;
const canEmail = (g) => !g.stopEmails && g.status !== "DECLINED";

function inviteBody(run, g, reminder) {
  const e = run.event;
  return `Hi ${g.name},\n\n${reminder ? "A gentle reminder: we haven't heard back from you yet. " : ""}You're invited to ${e.event_name}.\n\nPlease reply to this email and let us know:\n1. Are you coming? (yes / no)\n2. Are you bringing anyone? If so, how many people?\n3. Any dietary requirements for you or your guests?\n\nJust reply in your own words.\n\nBasil & Brass Events\nRef: ${e.event_id}/${g.guest_id}`;
}

// Actions that are due at `now` (invites, reminders, close-out emails).
export function dueActions(run, now) {
  const a = [];
  const e = run.event;
  if (now < run.closesAt) {
    for (const g of run.guests) {
      if (g.invitedAt == null && canEmail(g)) a.push({ kind: "invite", guestId: g.guest_id, to: g.email, subject: `${tag(run)} You're invited: ${e.event_name} – please RSVP (ref ${g.guest_id})`, text: inviteBody(run, g, false) });
      else if (g.invitedAt != null && g.status === "PENDING" && canEmail(g) && g.reminders < MAX_REMINDERS && now - g.lastContactAt >= e.reminder_gap_minutes * MIN)
        a.push({ kind: "reminder", guestId: g.guest_id, to: g.email, subject: `${tag(run)} Reminder ${g.reminders + 1}: RSVP for ${e.event_name} (ref ${g.guest_id})`, text: inviteBody(run, g, true) });
    }
    return a;
  }
  // Window closed: compute final allocation once, then emit escalations, waitlist notices and the host report.
  const rep = run.report || computeReport(run);
  for (const id of rep.escalate) {
    const g = run.guests.find((x) => x.guest_id === id);
    if (!g.escalated) a.push({ kind: "escalation", guestId: id, to: e.host_email, subject: `${tag(run)} ESCALATION [${id}]`,
      text: `VIP guest ${id} (${g.name}, ${g.email}) has not given a reply by the time the RSVP window for ${e.event_name} closed.\n\nThey are NOT counted in the final headcount. This is your call: please contact them directly if you want to hold a seat.\n\nBasil & Brass RSVP Agent` });
  }
  for (const id of rep.waitlisted) {
    const g = run.guests.find((x) => x.guest_id === id);
    if (!g.waitlistNotified && !g.stopEmails) a.push({ kind: "waitlist", guestId: id, to: g.email, subject: `${tag(run)} You're on the waitlist for ${e.event_name} (ref ${id})`,
      text: `Hi ${g.name},\n\nThank you for replying. Unfortunately ${e.event_name} is now at full venue capacity, so you${g.plusOnes ? ` and your ${g.plusOnes} guest${g.plusOnes > 1 ? "s" : ""}` : ""} are on the WAITLIST and do not have a confirmed seat. We'll be in touch if a seat opens up.\n\nBasil & Brass Events\nRef: ${e.event_id}/${id}` });
  }
  if (!run.finalSent && rep.escalate.every((id) => run.guests.find((x) => x.guest_id === id).escalated || a.some((y) => y.guestId === id)))
    a.push({ kind: "final", to: e.host_email, subject: `${tag(run)} Final headcount`, text: rep.text });
  return a;
}

export function commit(run, action, now) {
  run.outbox.push({ at: now, kind: action.kind, to: action.to, subject: action.subject, text: action.text, guestId: action.guestId || null });
  const g = action.guestId && run.guests.find((x) => x.guest_id === action.guestId);
  if (action.kind === "invite") { g.invitedAt = now; g.lastContactAt = now; }
  else if (action.kind === "reminder") { g.reminders += 1; g.lastContactAt = now; }
  else if (action.kind === "clarify") { g.clarifySent = true; g.lastContactAt = now; }
  else if (action.kind === "escalation") g.escalated = true;
  else if (action.kind === "waitlist") g.waitlistNotified = true;
  else if (action.kind === "final") { run.finalSent = true; run.closed = true; }
}

// Apply a parsed guest reply. Returns follow-up actions (e.g. one clarification email).
export function applyReply(run, guestId, text, parsed, now) {
  const g = run.guests.find((x) => x.guest_id === guestId);
  if (!g) return [];
  g.replies.push({ at: now, text: String(text).slice(0, 2000), parsed });
  if (now >= run.closesAt || run.report) { g.replies[g.replies.length - 1].ignored = "after window closed"; return []; }
  if (parsed.stop_emails) g.stopEmails = true;
  const actions = [];
  if (parsed.intent === "yes") {
    if (g.status !== "ATTENDING" || g.plusOnes !== parsed.plus_ones) g.decidedAt = now;
    g.status = "ATTENDING"; g.plusOnes = parsed.plus_ones; if (parsed.dietary.length || !g.dietary.length) g.dietary = parsed.dietary;
  } else if (parsed.intent === "no") {
    g.status = "DECLINED"; g.plusOnes = 0; g.dietary = []; g.decidedAt = now;
  } else if (parsed.stop_emails && g.status === "PENDING") {
    // "leave me alone" without an answer: never email again, counted as not attending.
    g.status = "DECLINED"; g.decidedAt = now;
  } else if (g.status === "PENDING" || g.status === "UNCLEAR") {
    // maybe / unclear: one clarification email, then count as not attending.
    if (!g.clarifySent && canEmail(g)) {
      g.status = "UNCLEAR";
      actions.push({ kind: "clarify", guestId: g.guest_id, to: g.email, subject: `${tag(run)} Quick question about your RSVP for ${run.event.event_name} (ref ${g.guest_id})`,
        text: `Hi ${g.name},\n\nThanks for your reply. We need a clear answer to confirm seats and catering:\n- Will you attend? Please reply YES or NO.\n- If yes, how many people are you bringing (0 if none)?\n- Any dietary requirements?\n\nIf we don't get a clear answer, we'll have to count you as not attending.\n\nBasil & Brass Events\nRef: ${run.event.event_id}/${g.guest_id}` });
    } else { g.status = "NOT_ATTENDING_UNCLEAR"; g.decidedAt = now; }
  }
  // An unclear reply after an earlier clear answer leaves that answer in place.
  return actions;
}

export function computeReport(run) {
  const e = run.event;
  const byOrder = (a, b) => (a.decidedAt - b.decidedAt) || (a.order - b.order);
  const attending = run.guests.filter((g) => g.status === "ATTENDING");
  const queue = [...attending.filter((g) => g.vip).sort(byOrder), ...attending.filter((g) => !g.vip).sort(byOrder)];
  let seats = e.venue_capacity; const seated = new Set(), waitlisted = [];
  for (const g of queue) { const size = 1 + g.plusOnes; if (size <= seats) { seats -= size; seated.add(g.guest_id); } else waitlisted.push(g.guest_id); }
  const escalate = [];
  const lines = run.guests.map((g) => {
    let st, n = 0;
    if (seated.has(g.guest_id)) { st = "ATTENDING"; n = 1 + g.plusOnes; }
    else if (g.status === "ATTENDING") st = "WAITLISTED";
    else if (g.status === "PENDING") { st = "NO_REPLY"; if (g.vip) escalate.push(g.guest_id); }
    else if (g.status === "UNCLEAR" || g.status === "NOT_ATTENDING_UNCLEAR") st = "DECLINED"; // still unclear after one clarification => not attending
    else st = "DECLINED";
    g.final = st;
    return `${g.guest_id} | ${st} | ${n}`;
  });
  const total = run.guests.reduce((s, g) => s + (seated.has(g.guest_id) ? 1 + g.plusOnes : 0), 0);
  const diet = {};
  for (const g of run.guests) if (seated.has(g.guest_id)) for (const d of g.dietary) diet[d.label] = (diet[d.label] || 0) + Math.min(d.count, 1 + g.plusOnes);
  const dietLines = Object.keys(diet).sort().map((k) => `${k}: ${diet[k]}`);
  const text = [...lines, "", `Total headcount: ${total}`, "", "Dietary requirements:", ...(dietLines.length ? dietLines : ["none reported"])].join("\n");
  run.report = { lines, total, dietary: diet, waitlisted, escalate, seated: [...seated], text, capacity: e.venue_capacity };
  return run.report;
}

export function validationEmail(event, errors, filename) {
  const id = event?.event_id || "NO-EVENT-ID";
  return { kind: "invalid", to: event?.host_email, subject: `[${id}] Guest list problem – nothing was sent to guests`,
    text: `Hi,\n\nThe guest list${filename ? ` "${filename}"` : ""} you uploaded could not be processed, so NO emails have been sent to any guest.\n\nWhat's wrong:\n${errors.map((e) => `- ${e}`).join("\n")}\n\nPlease fix the file and upload it again.\n\nBasil & Brass RSVP Agent` };
}
