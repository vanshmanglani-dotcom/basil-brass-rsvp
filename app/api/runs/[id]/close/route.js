import * as db from "../../../../../lib/db.js";
import { advance } from "../../../../../lib/runner.js";
import { json, withLock, publicRun } from "../../../../../lib/http.js";
export const runtime = "nodejs"; export const dynamic = "force-dynamic"; export const maxDuration = 60;
// Demo helper: close the RSVP window now and send the final report.
export async function POST(_req, { params }) {
  const { id } = await params;
  try {
    return await withLock(async () => {
      const run = await db.getRun(id);
      if (!run) return json({ ok: false, error: "run not found" }, 404);
      const now = Date.now();
      if (!run.finalSent) { run.closesAt = Math.min(run.closesAt, now); await advance(run, now); await db.saveRun(run); }
      return json({ ok: true, run: publicRun(run) });
    });
  } catch (e) { return json({ ok: false, error: e.message }, 503); }
}
