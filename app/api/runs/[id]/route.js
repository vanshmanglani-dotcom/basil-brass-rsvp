import * as db from "../../../../lib/db.js";
import { json, publicRun } from "../../../../lib/http.js";
export const runtime = "nodejs"; export const dynamic = "force-dynamic";
export async function GET(_req, { params }) {
  const { id } = await params;
  const r = await db.getRun(id).catch(() => null);
  return r ? json(publicRun(r)) : json({ error: "not found" }, 404);
}
