import { after } from "next/server";
const base = (req) => process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : new URL(req.url).origin;
// Fire-and-forget: start the background processing loop after the response is sent.
export function kickLoop(req) {
  const url = `${base(req)}/api/tick?loop=1`;
  after(async () => { try { const c = new AbortController(); setTimeout(() => c.abort(), 4000); await fetch(url, { signal: c.signal, cache: "no-store" }); } catch {} });
}
