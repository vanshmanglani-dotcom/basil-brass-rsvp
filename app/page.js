"use client";
import { useEffect, useState } from "react";
export default function Home() {
  const [file, setFile] = useState(null), [busy, setBusy] = useState(false), [res, setRes] = useState(null), [health, setHealth] = useState(null);
  useEffect(() => { fetch("/api/health").then((r) => r.json()).then(setHealth).catch(() => {}); }, []);
  async function submit(e) {
    e.preventDefault(); if (!file) return setRes({ ok: false, errors: ["Please choose the roster .xlsx file first."] });
    setBusy(true); setRes(null);
    try {
      const fd = new FormData(); fd.append("file", file);
      const r = await fetch("/api/upload", { method: "POST", body: fd }); const j = await r.json(); setRes(j);
      if (j.ok) setTimeout(() => (location.href = `/run/${j.runId}`), 900);
    } catch (err) { setRes({ ok: false, errors: ["Upload failed: " + err.message] }); } finally { setBusy(false); }
  }
  return (<main>
    <h1>Basil &amp; Brass — RSVP Headcount Agent</h1>
    <p className="sub">Upload one event's guest list. The agent emails every guest, chases non-replies, reads replies in plain English, applies venue capacity (VIPs first, then reply order), and emails the host one <b>Final headcount</b> when the RSVP window closes.</p>
    <div className="card">
      <form onSubmit={submit} className="row">
        <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        <button className="btn" disabled={busy}>{busy ? "Checking file…" : "Upload guest list & start RSVPs"}</button>
        <a href="/api/template" className="muted">Download input template</a>
      </form>
      {res && !res.ok && (<div className="err" style={{ marginTop: 16 }}><b>{res.message || "The file can't be processed. Nothing was sent to guests."}</b><ul>{(res.errors || []).map((e, i) => <li key={i}>{e}</li>)}</ul></div>)}
      {res && res.ok && (<div className="ok" style={{ marginTop: 16 }}>Started <b>{res.event.event_id}</b> – {res.event.event_name}: {res.invitesSent} invitations sent. RSVP window closes {new Date(res.closesAt).toLocaleString()}. Opening the live tracker…</div>)}
    </div>
    <div className="card muted">
      <b>Input format</b> (.xlsx, two sheets): <code>Guests</code>: guest_id, name, email, vip (Yes/No) · <code>Event</code>: event_id, event_name, venue_capacity, host_email, reminder_gap_minutes, rsvp_window_minutes.<br />
      API: <code>POST /api/upload</code> (multipart field <code>file</code>, or raw body) → JSON. Status: <code>GET /api/runs/&lt;runId&gt;</code>.<br />
      {health && <>Mode: email <b>{health.email}</b> · AI reply reading <b>{health.ai ? "on" : "rules only"}</b></>}
    </div>
  </main>);
}
