import { neon } from "@neondatabase/serverless";
let _sql, _ready;
// In-memory fallback for local development / tests when DATABASE_URL is not set.
const MEM = !process.env.DATABASE_URL ? { runs: new Map(), locks: new Map(), seen: new Set() } : null;
const clone = (x) => JSON.parse(JSON.stringify(x));
const sql = () => (_sql ||= neon(process.env.DATABASE_URL));

async function ready() {
  if (!_ready) _ready = (async () => {
    await sql()`CREATE TABLE IF NOT EXISTS runs (id text PRIMARY KEY, event_id text NOT NULL, status text NOT NULL, data jsonb NOT NULL, version int NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`;
    await sql()`CREATE TABLE IF NOT EXISTS locks (k text PRIMARY KEY, owner text, expires_at timestamptz NOT NULL)`;
    await sql()`CREATE TABLE IF NOT EXISTS seen_messages (id text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())`;
  })().catch((e) => { _ready = null; throw e; });
  return _ready;
}

export async function insertRun(run) {
  if (MEM) { const { _v, ...d } = run; MEM.runs.set(run.runId, { data: clone(d), version: 0, status: "active", created: Date.now() }); run._v = 0; return; }
  await ready();
  await sql()`INSERT INTO runs (id, event_id, status, data) VALUES (${run.runId}, ${run.event.event_id}, ${run.finalSent ? "done" : "active"}, ${JSON.stringify(run)})`;
  run._v = 0;
}
export async function saveRun(run) {
  if (MEM) { const r = MEM.runs.get(run.runId); if (!r || r.version !== (run._v ?? 0)) throw new Error("concurrent update"); const { _v, ...d } = run; r.data = clone(d); r.version++; r.status = run.done ? "done" : "active"; run._v = r.version; return; }
  await ready();
  const v = run._v ?? 0; const { _v, ...data } = run;
  const rows = await sql()`UPDATE runs SET data = ${JSON.stringify(data)}, status = ${run.done ? "done" : "active"}, version = version + 1, updated_at = now() WHERE id = ${run.runId} AND version = ${v} RETURNING version`;
  if (!rows.length) throw new Error("concurrent update");
  run._v = rows[0].version;
}
export async function getRun(id) {
  if (MEM) { const r = MEM.runs.get(id); return r ? { ...clone(r.data), _v: r.version } : null; }
  await ready();
  const rows = await sql()`SELECT data, version FROM runs WHERE id = ${id}`;
  return rows[0] ? { ...rows[0].data, _v: rows[0].version } : null;
}
export async function activeRuns() {
  if (MEM) return [...MEM.runs.values()].filter((r) => r.status === "active").map((r) => ({ ...clone(r.data), _v: r.version }));
  await ready();
  const rows = await sql()`SELECT data, version FROM runs WHERE status = 'active' ORDER BY created_at`;
  return rows.map((r) => ({ ...r.data, _v: r.version }));
}
// Compact summaries for the dashboard list.
const summary = (d, status) => {
  const att = d.guests.filter((g) => (g.final || g.status) === "ATTENDING");
  return { runId: d.runId, event: d.event, status, mode: d.mode, startedAt: d.startedAt, closesAt: d.closesAt, finalSent: d.finalSent,
    guests: d.guests.length, replied: d.guests.filter((g) => g.replies?.length).length, emails: d.outbox.length,
    seats: att.reduce((s, g) => s + 1 + g.plusOnes, 0), total: d.report?.total ?? null };
};
export async function recentRuns(limit = 20) {
  if (MEM) return [...MEM.runs.values()].sort((a, b) => b.created - a.created).slice(0, limit).map((r) => summary(r.data, r.status));
  await ready();
  const rows = await sql()`SELECT data, status FROM runs ORDER BY created_at DESC LIMIT ${limit}`;
  return rows.map((r) => summary(r.data, r.status));
}
export async function lock(k, owner, seconds) {
  if (MEM) { const l = MEM.locks.get(k); if (l && l.exp > Date.now() && l.owner !== owner) return false; MEM.locks.set(k, { owner, exp: Date.now() + seconds * 1000 }); return true; }
  await ready();
  const rows = await sql()`INSERT INTO locks (k, owner, expires_at) VALUES (${k}, ${owner}, now() + make_interval(secs => ${seconds}))
    ON CONFLICT (k) DO UPDATE SET owner = EXCLUDED.owner, expires_at = EXCLUDED.expires_at WHERE locks.expires_at < now() OR locks.owner = EXCLUDED.owner RETURNING owner`;
  return rows.length > 0;
}
export async function unlock(k, owner) { if (MEM) { if (MEM.locks.get(k)?.owner === owner) MEM.locks.delete(k); return; } await ready(); await sql()`DELETE FROM locks WHERE k = ${k} AND owner = ${owner}`; }
export async function markSeen(id) {
  if (MEM) { if (MEM.seen.has(id)) return false; MEM.seen.add(id); return true; }
  await ready();
  const rows = await sql()`INSERT INTO seen_messages (id) VALUES (${id}) ON CONFLICT DO NOTHING RETURNING id`;
  return rows.length > 0; // true if first time
}
