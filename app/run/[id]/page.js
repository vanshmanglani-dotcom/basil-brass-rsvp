"use client";
import { use, useEffect, useState, useCallback } from "react";
const fmt = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`; };
export default function RunPage({ params }) {
  const { id } = use(params);
  const [run, setRun] = useState(null), [err, setErr] = useState(""), [gid, setGid] = useState(""), [text, setText] = useState(""), [msg, setMsg] = useState(""), [tickNow, setTickNow] = useState(Date.now());
  const load = useCallback(() => fetch(`/api/runs/${id}`, { cache: "no-store" }).then((r) => r.json()).then((j) => (j.error ? setErr(j.error) : setRun(j))).catch(() => {}), [id]);
  useEffect(() => { load(); const a = setInterval(load, 5000); const b = setInterval(() => fetch("/api/tick", { cache: "no-store" }).catch(() => {}), 20000); const c = setInterval(() => setTickNow(Date.now()), 1000); return () => { clearInterval(a); clearInterval(b); clearInterval(c); }; }, [load]);
  if (err) return <main><div className="err">{err}</div></main>;
  if (!run) return <main>Loading…</main>;
  const e = run.event, closed = run.finalSent;
  async function send(ev) { ev.preventDefault(); setMsg("Reading reply…"); const r = await fetch(`/api/runs/${id}/reply`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ guest_id: gid, text }) }); const j = await r.json(); setMsg(j.ok ? `Understood as: ${j.parsed.intent}${j.parsed.plus_ones ? ` +${j.parsed.plus_ones}` : ""}${j.parsed.dietary?.length ? ` · ${j.parsed.dietary.map((d) => d.label).join(", ")}` : ""}${j.parsed.stop_emails ? " · no more emails" : ""} (${j.parsed.source})` : j.error); setText(""); load(); }
  async function closeNow() { if (!confirm("Close the RSVP window now and send the final headcount to the host?")) return; await fetch(`/api/runs/${id}/close`, { method: "POST" }); load(); }
  const seated = run.guests.reduce((s, g) => s + (g.status === "ATTENDING" ? 1 + g.plusOnes : 0), 0);
  return (<main>
    <a href="/" className="muted">← New upload</a>
    <h1>[{e.event_id}] {e.event_name}</h1>
    <p className="sub">Capacity {e.venue_capacity} · reminders every {e.reminder_gap_minutes} min (max 2) · host {e.host_email} · mode: {run.mode}<br />
      {closed ? <b>RSVP window closed — final headcount sent to host.</b> : <>Window closes in <b>{fmt(run.closesAt - tickNow)}</b> · currently {seated} seat(s) requested</>}</p>
    {run.report && (<><h2>Final headcount (sent to host)</h2><pre>{run.report.text}</pre></>)}
    <h2>Guests</h2>
    <div className="card" style={{ padding: 0, overflowX: "auto" }}><table><thead><tr><th>ID</th><th>Name</th><th>VIP</th><th>Status</th><th>Party</th><th>Dietary</th><th>Reminders</th><th>Last reply</th></tr></thead><tbody>
      {run.guests.map((g) => { const st = g.final || g.status; const last = g.replies[g.replies.length - 1]; return (<tr key={g.guest_id}><td>{g.guest_id}</td><td>{g.name}<div className="muted">{g.email}</div></td><td>{g.vip ? "★ VIP" : ""}</td><td><span className={`pill ${st}`}>{st.replace(/_/g, " ")}</span>{g.stopEmails && <div className="muted">no more emails</div>}</td><td>{g.status === "ATTENDING" ? 1 + g.plusOnes : 0}</td><td>{g.dietary.map((d) => `${d.label}${d.count > 1 ? ` ×${d.count}` : ""}`).join(", ")}</td><td>{g.reminders}</td><td className="muted">{last ? `"${last.text.slice(0, 80)}"` : "—"}</td></tr>); })}
    </tbody></table></div>
    {!closed && (<div className="card"><b>Simulate a guest reply</b> <span className="muted">(same pipeline as a real email reply)</span>
      <form onSubmit={send} className="row" style={{ marginTop: 10 }}><select value={gid} onChange={(x) => setGid(x.target.value)} required><option value="">Guest…</option>{run.guests.map((g) => <option key={g.guest_id} value={g.guest_id}>{g.guest_id} {g.name}</option>)}</select>
        <input style={{ flex: 1, minWidth: 260 }} value={text} onChange={(x) => setText(x.target.value)} placeholder='e.g. "Yes! will bring my wife, she is vegan"' required /><button className="btn">Send reply</button></form>
      {msg && <p className="muted">{msg}</p>}
      <button className="btn ghost" onClick={closeNow} style={{ marginTop: 8 }}>Demo: close RSVP window now</button></div>)}
    <h2>Emails sent ({run.outbox.length})</h2>
    {[...run.outbox].reverse().map((o, i) => (<details key={i} className="card" style={{ padding: 12 }}><summary><b>{o.subject}</b> <span className="muted">→ {o.to} · {new Date(o.at).toLocaleTimeString()}</span></summary><pre>{o.text}</pre></details>))}
    {run.errors?.length > 0 && <div className="err">Send errors (will retry): {run.errors.slice(-3).map((x) => `${x.kind} → ${x.to}: ${x.error}`).join(" | ")}</div>}
  </main>);
}
