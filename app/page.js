"use client";
import { useEffect, useRef, useState } from "react";
import { Icon, I, Orb, ago } from "./ui/kit.js";

const STEPS = ["Reading the workbook", "Finding the Guests and Event sheets", "Checking every guest row and email", "Checking capacity, reminder gap and RSVP window", "Emailing every guest"];

export default function Home() {
  const [runs, setRuns] = useState(null), [hot, setHot] = useState(false), [phase, setPhase] = useState("idle"), [step, setStep] = useState(0), [res, setRes] = useState(null), [file, setFile] = useState(null);
  const inp = useRef(null);
  const load = () => fetch("/api/runs", { cache: "no-store" }).then((r) => r.json()).then((j) => setRuns(j.runs || [])).catch(() => setRuns([]));
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, []);

  async function upload(f) {
    if (!f) return;
    setFile(f); setRes(null); setPhase("think"); setStep(0);
    if (!/\.xlsx$/i.test(f.name)) { /* still send: the server gives the precise reason */ }
    const tick = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 450);
    try {
      const fd = new FormData(); fd.append("file", f);
      const [r] = await Promise.all([fetch("/api/upload", { method: "POST", body: fd }), new Promise((x) => setTimeout(x, 1800))]);
      const j = await r.json().catch(() => ({ ok: false, errors: [`Server returned ${r.status}.`] }));
      clearInterval(tick); setRes(j); setStep(STEPS.length); setPhase(j.ok ? "ok" : "bad");
      if (j.ok) setTimeout(() => (location.href = `/run/${j.runId}`), 1400); else load();
    } catch (e) { clearInterval(tick); setRes({ ok: false, errors: ["Couldn't reach the server: " + e.message] }); setPhase("bad"); }
    if (inp.current) inp.current.value = "";
  }
  const onDrop = (e) => { e.preventDefault(); setHot(false); upload(e.dataTransfer.files?.[0]); };

  const R = runs || [];
  const active = R.filter((r) => r.status === "active").length;
  const guests = R.reduce((s, r) => s + r.guests, 0), replied = R.reduce((s, r) => s + r.replied, 0), emails = R.reduce((s, r) => s + r.emails, 0);
  const kpis = [["Events run", R.length, `${active} live now`], ["Guests contacted", guests, `${R.length ? Math.round(guests / R.length) : 0} per event`], ["Reply rate", guests ? Math.round((replied / guests) * 100) + "%" : "—", `${replied} replies read`], ["Emails sent", emails, "0 to caterers, ever"]];

  return (<>
    <div className="top"><div><h1>Dashboard</h1><p>Upload a guest list. The agent chases every RSVP and sends the host one headcount they can trust.</p></div>
      <a className="btn" href="/api/template"><Icon d={I.file} s={15} />Input template</a></div>

    <div className="grid g4" style={{ marginBottom: 14 }}>
      {kpis.map(([l, v, d]) => (<div key={l} className="card kpi"><div className="lab">{l}</div><div className="val">{runs ? v : <span className="dim">—</span>}</div><div className="delta">{d}</div></div>))}
    </div>

    <div id="upload" className="card" style={{ padding: 14, marginBottom: 14 }}>
      <div className={`drop ${hot ? "hot" : ""}`} onClick={() => phase !== "think" && inp.current?.click()} onDragOver={(e) => { e.preventDefault(); setHot(true); }} onDragLeave={() => setHot(false)} onDrop={onDrop}>
        <input ref={inp} type="file" accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={(e) => upload(e.target.files?.[0])} />
        <Orb size="lg" state={phase === "think" ? "think" : phase === "bad" ? "err" : phase === "ok" ? "ok" : ""} />
        {phase === "idle" && (<><h2>Drop the guest list here</h2><p>One .xlsx per event, with a <b>Guests</b> sheet and an <b>Event</b> sheet. Click to browse.</p></>)}
        {phase === "think" && (<><h2 className="shimmer">Thinking…</h2><p>{file?.name}</p></>)}
        {phase === "ok" && (<><h2>Invitations are out</h2><p>[{res.event.event_id}] {res.event.event_name}: {res.invitesSent} of {res.guests} guests emailed. RSVP closes {new Date(res.closesAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}. Opening the live view…</p></>)}
        {phase === "bad" && (<><h2>Nothing was sent to guests</h2><p>{res?.hostNotified ? "The host has been emailed this list of problems." : "Fix these problems and drop the file again."}</p></>)}
        {phase !== "idle" && (<div className="steps" onClick={(e) => e.stopPropagation()}>
          {phase !== "bad" && STEPS.map((s, i) => i <= step && (<div key={s} className={`step ${i < step || phase === "ok" ? "ok" : ""}`}><i>{i < step || phase === "ok" ? "✓" : "·"}</i>{s}</div>))}
          {phase === "bad" && (res?.errors || []).map((e, i) => (<div key={i} className="step bad"><i>!</i>{e}</div>))}
          {phase === "bad" && <button className="btn" style={{ alignSelf: "center", marginTop: 8 }} onClick={() => { setPhase("idle"); setRes(null); }}>Try another file</button>}
        </div>)}
      </div>
    </div>

    <div id="events" className="card" style={{ marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><div><h3>Events</h3><div className="sub">Every upload is its own run. Click one to see it live.</div></div><span className="chip">{active} live</span></div>
      {!runs ? <div className="empty">Loading…</div> : !R.length ? <div className="empty">No events yet. Drop a guest list above to start one.</div> : (
        <div style={{ overflowX: "auto", marginTop: 10 }}><table className="tbl"><thead><tr><th>Event</th><th>Status</th><th>Seats</th><th>Replies</th><th>Emails</th><th>Started</th></tr></thead><tbody>
          {R.map((r) => { const cap = r.event.venue_capacity, seats = r.total ?? r.seats; return (<tr key={r.runId} style={{ cursor: "pointer" }} onClick={() => (location.href = `/run/${r.runId}`)}>
            <td><b>[{r.event.event_id}]</b> {r.event.event_name}<div className="muted">{r.event.host_email}</div></td>
            <td>{r.finalSent ? <span className="pill ATTENDING">Final sent</span> : Date.now() > r.closesAt ? <span className="pill WAITLISTED">Closing</span> : <span className="pill UNCLEAR">Collecting RSVPs</span>}</td>
            <td style={{ minWidth: 140 }}>{seats} / {cap}<div className="bar" style={{ marginTop: 6 }}><i className={seats > cap ? "over" : ""} style={{ width: `${Math.min(100, (seats / cap) * 100)}%` }} /></div></td>
            <td>{r.replied} / {r.guests}</td><td>{r.emails}</td><td className="muted">{ago(r.startedAt)}</td></tr>); })}
        </tbody></table></div>)}
    </div>

    <div id="api" className="grid g2">
      <div className="card"><h3>API for automated tests</h3><div className="sub" style={{ marginBottom: 10 }}>Send the same .xlsx straight to the app. Answers are JSON: 200 when started, 400 with a list of every problem.</div>
        <pre className="report" style={{ fontSize: 12 }}>{`curl -F file=@roster.xlsx ${typeof window !== "undefined" ? location.origin : ""}/api/upload
# also accepted: POST /, raw .xlsx body, or JSON {file: <base64>} / {guests:[…], event:{…}}

GET  /api/runs/<runId>            state, emails and final report
POST /api/runs/<runId>/reply      {"guest_id":"G001","text":"yes +1, vegan"}
POST /api/runs/<runId>/close      close the RSVP window now (demo)`}</pre></div>
      <div className="card"><h3>What the host receives</h3><div className="sub" style={{ marginBottom: 10 }}>One email, subject <span className="mono">[EV-01] Final headcount</span>.</div>
        <div className="report" style={{ fontSize: 12 }}>{"G001 | ATTENDING | 2\nG002 | DECLINED | 0\nG003 | WAITLISTED | 0\nG004 | NO_REPLY | 0\n\nTotal headcount: 2\n\nDietary requirements:\nvegetarian: 1"}</div></div>
    </div>
  </>);
}
