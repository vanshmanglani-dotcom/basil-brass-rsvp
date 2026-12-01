import { tick } from "../../../lib/runner.js";
import { json } from "../../../lib/http.js";
import * as db from "../../../lib/db.js";
import { kickLoop } from "../../../lib/loop.js";
export const runtime = "nodejs"; export const dynamic = "force-dynamic"; export const maxDuration = 300;

// GET /api/tick         -> one processing pass (poll inbox, send due reminders, close windows)
// GET /api/tick?loop=1  -> keeps processing every 20s for ~4 min while events are active, then re-triggers itself.
export async function GET(req) {
  const loop = new URL(req.url).searchParams.get("loop");
  if (!loop) { try { return json(await tick()); } catch (e) { return json({ error: e.message }, 500); } }
  const owner = "loop-" + Date.now();
  if (!(await db.lock("loop", owner, 290))) return json({ skipped: "loop already running" });
  const start = Date.now(); let last = {};
  try {
    while (Date.now() - start < 240_000) {
      try { last = await tick(); } catch (e) { last = { error: e.message }; }
      if (last.active === 0) break;
      await new Promise((r) => setTimeout(r, 20_000));
    }
  } finally { await db.unlock("loop", owner).catch(() => {}); }
  if (last.active !== 0) kickLoop(req);
  return json({ loop: "done", last });
}
export const POST = GET;
