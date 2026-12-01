import * as db from "./db.js";
import { randomUUID } from "node:crypto";
export const json = (data, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store", "access-control-allow-origin": "*" } });
export async function withLock(fn) {
  const owner = randomUUID();
  for (let i = 0; i < 40; i++) {
    if (await db.lock("tick", owner, 120)) { try { return await fn(); } finally { await db.unlock("tick", owner); } }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("busy, try again");
}
export function publicRun(r) {
  if (!r) return null;
  const { _v, ...rest } = r;
  return { ...rest, now: Date.now(), closesAtIso: new Date(r.closesAt).toISOString() };
}
