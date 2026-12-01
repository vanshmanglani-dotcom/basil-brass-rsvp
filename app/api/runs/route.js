import * as db from "../../../lib/db.js";
import { json } from "../../../lib/http.js";
export const runtime = "nodejs"; export const dynamic = "force-dynamic";
export async function GET() {
  try { return json({ runs: await db.recentRuns(25) }); } catch (e) { return json({ runs: [], error: e.message }, 500); }
}
