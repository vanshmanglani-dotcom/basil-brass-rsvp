import { json } from "../../../lib/http.js";
import { mailConfigured } from "../../../lib/mail.js";
export const dynamic = "force-dynamic";
export async function GET() { return json({ ok: true, email: mailConfigured() ? "gmail" : "simulation", ai: !!(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || process.env.VERCEL), db: !!process.env.DATABASE_URL }); }
