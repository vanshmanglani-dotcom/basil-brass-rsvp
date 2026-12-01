import * as db from "../../../../../lib/db.js";
import { ingestReply } from "../../../../../lib/runner.js";
import { json, withLock } from "../../../../../lib/http.js";
export const runtime = "nodejs"; export const dynamic = "force-dynamic"; export const maxDuration = 60;
// Simulate an inbound guest reply: { guest_id | email, text }
export async function POST(req, { params }) {
  const { id } = await params;
  let body; try { body = await req.json(); } catch { return json({ ok: false, error: "Send JSON: {guest_id, text}" }, 400); }
  try {
    return await withLock(async () => {
      const run = await db.getRun(id);
      if (!run) return json({ ok: false, error: "run not found" }, 404);
      const g = run.guests.find((x) => (body.guest_id && x.guest_id.toUpperCase() === String(body.guest_id).toUpperCase()) || (body.email && x.email === String(body.email).toLowerCase()));
      if (!g) return json({ ok: false, error: "guest not found in this event" }, 404);
      if (typeof body.text !== "string") return json({ ok: false, error: "text is required" }, 400);
      run.inbox.push({ at: Date.now(), from: g.email, subject: "(simulated reply)", guestId: g.guest_id });
      const res = await ingestReply(run, g.guest_id, body.text);
      await db.saveRun(run);
      return json(res);
    });
  } catch (e) { return json({ ok: false, error: e.message }, 503); }
}
