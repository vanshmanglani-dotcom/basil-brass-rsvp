import { json } from "../../../lib/http.js";
import { mailConfigured } from "../../../lib/mail.js";
import { llmParse } from "../../../lib/parse.js";
export const dynamic = "force-dynamic";
// GET /api/health        -> configuration summary
// GET /api/health?deep=1 -> also makes one real AI call to prove the reply reader works
export async function GET(req) {
  const base = { ok: true, email: mailConfigured() ? "gmail" : "simulation", ai: !!(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || process.env.VERCEL), db: !!process.env.DATABASE_URL };
  if (new URL(req.url).searchParams.get("deep")) {
    const mod = await import("../../../lib/parse.js");
    const r = await llmParse("Yes, coming with my wife. She is vegan.");
    base.aiCheck = r ? { ok: true, parsed: r } : { ok: false, error: mod.lastLlmError };
  }
  return json(base);
}
