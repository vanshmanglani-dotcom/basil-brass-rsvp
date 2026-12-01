"use client";
import { use, useEffect, useMemo, useRef, useState, useCallback } from "react";
import { Icon, I, Orb, Ring, fmtDur, ago } from "../../ui/kit.js";

const TABS = [["all", "All"], ["ATTENDING", "Attending"], ["PENDING", "Awaiting"], ["UNCLEAR", "Clarifying"], ["DECLINED", "Declined"], ["WAITLISTED", "Waitlisted"], ["NO_REPLY", "No reply"]];
const QUICK = ["Yes! Bringing my wife, she's vegan", "Maybe, let me check my calendar", "Sorry, can't make it", "Please stop emailing me", "We are 4, two vegetarians", "What's the dress code?"];
const statusOf = (g) => g.final || (g.status === "NOT_ATTENDING_UNCLEAR" ? "DECLINED" : g.status);
const label = (s) => ({ PENDING: "Awaiting", UNCLEAR: "Clarifying", NOT_ATTENDING_UNCLEAR: "Declined", NO_REPLY: "No reply" }[s] || s.charAt(0) + s.slice(1).toLowerCase());

function explain(r, prevUnclear) {
  const p = r.parsed || {};
  if (r.ignored) return { t: "This arrived after the RSVP window closed, so it isn't counted.", tags: ["ignored"] };
  const tags = [], dietary = (p.dietary || []).map((d) => `${d.label}${d.count > 1 ? ` ×${d.count}` : ""}`);
  let t;
  if (p.stop_emails && p.intent !== "yes") { t = "Asked not to be contacted. Counted as not attending; the agent will never email them again."; tags.push("opted out"); }
  else if (p.intent === "yes") { t = `Coming${p.plus_ones ? ` with ${p.plus_ones} guest${p.plus_ones > 1 ? "s" : ""}` : " alone"}. That's ${1 + p.plus_ones} seat${p.plus_ones ? "s" : ""}.`; tags.push("attending", `party of ${1 + p.plus_ones}`, ...dietary); }
  else if (p.intent === "no") { t = "Declined. They won't be emailed again."; tags.push("declined"); }
  else { t = prevUnclear ? "Still unclear after the clarifying email, so they're counted as not attending." : `"${p.intent === "maybe" ? "Maybe" : "Unclear"}" isn't an answer. Sent one clarifying email.`; tags.push(p.intent); }
  if (p.stop_emails && p.intent !== "no") tags.push("no more emails");
  tags.push(p.source === "llm" ? "AI" : "rules");
  return { t, tags };
}

function Chart({ run }) {
  const box = useRef(null); const [hov, setHov] = useState(null);
  const W = 760, H = 220, P = 30;
  const { pts, cap, maxY, t0, t1 } = useMemo(() => {
    const t0 = run.startedAt, t1 = Math.max(run.closesAt, t0 + 60000), cap = run.event.venue_capacity;
    const ev = run.guests.filter((g) => g.status === "ATTENDING" && g.decidedAt).map((g) => ({ t: g.decidedAt, n: 1 + g.plusOnes, id: g.guest_id })).sort((a, b) => a.t - b.t);
    let c = 0; const pts = [{ t: t0, y: 0 }]; for (const e of ev) { c += e.n; pts.push({ t: e.t, y: c, id: e.id }); }
    pts.push({ t: Math.min(Date.now(), t1), y: c });
    return { pts, cap, maxY: Math.max(cap, c, 4) * 1.15, t0, t1 };
  }, [run]);
  const x = (t) => P + ((t - t0) / (t1 - t0)) * (W - 2 * P), y = (v) => H - P - (v / maxY) * (H - 2 * P);
  let d = `M${x(pts[0].t)},${y(0)}`; for (let i = 1; i < pts.length; i++) d += ` L${x(pts[i].t)},${y(pts[i - 1].y)} L${x(pts[i].t)},${y(pts[i].y)}`;
  const area = d + ` L${x(pts[pts.length - 1].t)},${y(0)} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => t0 + f * (t1 - t0));
  const move = (e) => { const r = box.current.getBoundingClientRect(); const t = t0 + ((e.clientX - r.left) / r.width * W - P) / (W - 2 * P) * (t1 - t0); let best = pts[0]; for (const p of pts) if (p.t <= t) best = p; setHov({ px: (x(Math.max(t0, Math.min(t, t1))) / W) * 100, p: best, t }); };
  return (<div style={{ position: "relative" }} ref={box} onMouseMove={move} onMouseLeave={() => setHov(null)}>
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block" }}>
      <defs><linearGradient id="ag" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".22" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient></defs>
      {[0, 0.5, 1].map((f) => <line key={f} x1={P} x2={W - P} y1={y(maxY / 1.15 * f)} y2={y(maxY / 1.15 * f)} stroke="#ffffff0d" />)}
      <line x1={P} x2={W - P} y1={y(cap)} y2={y(cap)} stroke="#f5b94a" strokeDasharray="4 5" opacity=".7" />
      <text x={W - P} y={y(cap) - 6} fill="#f5b94a" fontSize="10.5" textAnchor="end">capacity {cap}</text>
      <path d={area} fill="url(#ag)" /><path d={d} stroke="#fff" strokeWidth="1.8" fill="none" />
      {Date.now() < t1 && <line x1={x(Date.now())} x2={x(Date.now())} y1={P} y2={H - P} stroke="#ffffff30" strokeDasharray="2 4" />}
      {ticks.map((t, i) => <text key={i} x={x(t)} y={H - 8} fill="#5d5d64" fontSize="10.5" textAnchor={i === 0 ? "start" : i === 4 ? "end" : "middle"}>{new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</text>)}
      {hov && <><line x1={hov.px * W / 100} x2={hov.px * W / 100} y1={P} y2={H - P} stroke="#fff" opacity=".5" /><circle cx={hov.px * W / 100} cy={y(hov.p.y)} r="4" fill="#fff" /></>}
    </svg>
    {hov && <div className="tip" style={{ left: `${hov.px}%`, top: `${(y(hov.p.y) / H) * 100}%` }}><span className="muted">{new Date(hov.t).toLocaleTimeString()}</span> · <b>{hov.p.y}</b> seats requested</div>}
  </div>);
}

export default function RunPage({ params }) {
  const { id } = use(params);
  const [run, setRun] = useState(null), [err, setErr] = useState(""), [tab, setTab] = useState("all"), [q, setQ] = useState(""), [gid, setGid] = useState(""), [text, setText] = useState(""), [pending, setPending] = useState(null), [now, setNow] = useState(Date.now()), [open, setOpen] = useState(null), [toast, setToast] = useState(""), [closing, setClosing] = useState(false);
  const feedRef = useRef(null);
  const load = useCallback(() => fetch(`/api/runs/${id}`, { cache: "no-store" }).then((r) => r.json()).then((j) => (j.error ? setErr(j.error) : setRun(j))).catch(() => {}), [id]);
  useEffect(() => { load(); const a = setInterval(load, 4000), b = setInterval(() => fetch("/api/tick", { cache: "no-store" }).catch(() => {}), 20000), c = setInterval(() => setNow(Date.now()), 1000); return () => { clearInterval(a); clearInterval(b); clearInterval(c); }; }, [load]);
  const feed = useMemo(() => { if (!run) return []; const out = []; for (const g of run.guests) { let u = 0; for (const r of g.replies) { out.push({ ...r, g, prevUnclear: u > 0 }); if (!r.ignored && ["maybe", "unclear"].includes(r.parsed?.intent) && !r.parsed?.stop_emails) u++; } } return out.sort((a, b) => a.at - b.at); }, [run]);
  useEffect(() => { feedRef.current?.scrollTo({ top: 1e6, behavior: "smooth" }); }, [feed.length, pending]);
  const flash = (m) => { setToast(m); setTimeout(() => setToast(""), 2200); };

  if (err) return <div className="card empty"><Orb state="err" size="lg" /><h3 style={{ marginTop: 14 }}>Event not found</h3><div className="sub">{err}</div><a className="btn" href="/" style={{ marginTop: 14 }}>Back to dashboard</a></div>;
  if (!run) return <div className="empty"><Orb state="think" size="lg" /><p className="shimmer">Loading event…</p></div>;

  const e = run.event, closed = run.finalSent, left = run.closesAt - now, span = run.closesAt - run.startedAt;
  const G = run.guests, st = (s) => G.filter((g) => statusOf(g) === s);
  const seats = st("ATTENDING").reduce((s, g) => s + 1 + g.plusOnes, 0);
  const counts = Object.fromEntries(TABS.map(([k]) => [k, k === "all" ? G.length : st(k).length]));
  const rows = G.filter((g) => (tab === "all" || statusOf(g) === tab) && (!q || `${g.guest_id} ${g.name} ${g.email}`.toLowerCase().includes(q.toLowerCase())));
  const diet = {}; for (const g of st("ATTENDING")) for (const d of g.dietary) diet[d.label] = (diet[d.label] || 0) + Math.min(d.count, 1 + g.plusOnes);
  const target = G.find((g) => g.guest_id === gid);

  async function send(t) {
    const msg = (t ?? text).trim(); if (!gid) return flash("Pick which guest is replying first"); if (!msg) return;
    setPending({ g: target, text: msg }); setText("");
    try { const r = await fetch(`/api/runs/${id}/reply`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ guest_id: gid, text: msg }) }); const j = await r.json(); if (!j.ok) flash(j.error || "Reply failed"); await load(); }
    catch { flash("Network error. Try again."); } finally { setPending(null); }
  }
  async function closeNow() { if (!confirm("Close the RSVP window now and send the final headcount to the host?")) return; setClosing(true); await fetch(`/api/runs/${id}/close`, { method: "POST" }).catch(() => {}); await load(); setClosing(false); }
  const copy = () => { navigator.clipboard?.writeText(run.report.text); flash("Final headcount copied"); };

  return (<>
    <div className="top">
      <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
        <a className="btn" href="/" style={{ padding: 8 }}><Icon d={I.back} /></a>
        <div><h1>[{e.event_id}] {e.event_name}</h1><p>Host <span className="mono">{e.host_email}</span> · reminders every {e.reminder_gap_minutes} min (max 2) · {run.mode === "email" ? "live Gmail" : "simulation mode"}</p></div>
      </div>
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        {closed ? <span className="pill ATTENDING">Final headcount sent</span> : left > 0 ? <><div style={{ textAlign: "right" }}><div className="muted" style={{ fontSize: 12 }}>RSVP window closes in</div><b>{fmtDur(left)}</b></div><Ring pct={1 - left / span} label={`${Math.round((1 - left / span) * 100)}%`} /></> : <span className="pill WAITLISTED"><span className="shimmer">Closing…</span></span>}
        {!closed && <button className="btn" onClick={closeNow} disabled={closing}>{closing ? "Closing…" : "Close window now"}</button>}
      </div>
    </div>

    <div className="grid g4" style={{ marginBottom: 14 }}>
      <div className="card kpi"><div className="lab">Seats requested<span>cap {e.venue_capacity}</span></div><div className="val">{seats}<small>/ {e.venue_capacity}</small></div><div className="bar"><i className={seats > e.venue_capacity ? "over" : ""} style={{ width: `${Math.min(100, (seats / e.venue_capacity) * 100)}%` }} /></div>{seats > e.venue_capacity && <div className="delta"><b className="r">over by {seats - e.venue_capacity}</b>: VIPs first, then reply order</div>}</div>
      <div className="card kpi"><div className="lab">Attending</div><div className="val">{counts.ATTENDING}<small>parties</small></div><div className="delta"><b>{G.length ? Math.round((G.filter((g) => g.replies.length).length / G.length) * 100) : 0}%</b> have replied</div></div>
      <div className="card kpi"><div className="lab">Waiting on</div><div className="val">{counts.PENDING + counts.UNCLEAR}<small>guests</small></div><div className="delta">{counts.UNCLEAR} clarifying · {G.filter((g) => g.vip && statusOf(g) === "PENDING").length} VIP{G.filter((g) => g.vip && statusOf(g) === "PENDING").length === 1 ? "" : "s"} silent</div></div>
      <div className="card kpi"><div className="lab">Emails sent</div><div className="val">{run.outbox.length}</div><div className="delta">{run.outbox.filter((o) => o.kind === "reminder").length} reminders · {run.outbox.filter((o) => o.kind === "clarify").length} clarifications</div></div>
    </div>

    <div className="grid g2" style={{ marginBottom: 14, alignItems: "stretch" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
        <div className="card"><div style={{ display: "flex", justifyContent: "space-between" }}><div><h3>Seat demand over time</h3><div style={{ fontSize: 26, fontWeight: 600, letterSpacing: "-.02em", marginTop: 4 }}>{seats} seats</div></div><div style={{ textAlign: "right" }}>{Object.keys(diet).length ? Object.entries(diet).map(([k, v]) => <span key={k} className="chip" style={{ margin: "0 0 6px 6px" }}>{k} · {v}</span>) : <span className="chip">No dietary needs yet</span>}</div></div><Chart run={run} /></div>

        <div className="card" style={{ minWidth: 0 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}><div><h3>Guests</h3><div className="sub">{G.length} on the list · {G.filter((g) => g.vip).length} VIP</div></div>
            <div style={{ position: "relative", width: 220 }}><input className="input" style={{ padding: "8px 12px 8px 32px" }} placeholder="Search guests" value={q} onChange={(x) => setQ(x.target.value)} /><span style={{ position: "absolute", left: 10, top: 9, color: "var(--dim)" }}><Icon d={I.search} s={15} /></span></div></div>
          <div className="tabs">{TABS.map(([k, l]) => <button key={k} className={`tab ${tab === k ? "on" : ""}`} onClick={() => setTab(k)}>{l}<span>{counts[k]}</span></button>)}</div>
          {!rows.length ? <div className="empty">No guests here.</div> : <div style={{ overflowX: "auto", maxHeight: 420, overflowY: "auto" }}><table className="tbl"><thead><tr><th>Guest</th><th>Status</th><th>Party</th><th>Dietary</th><th>Contact</th></tr></thead><tbody>
            {rows.map((g) => { const s = statusOf(g); return (<tr key={g.guest_id} onClick={() => setGid(g.guest_id)} style={{ cursor: "pointer" }}>
              <td><span className="mono dim">{g.guest_id}</span> <b style={{ fontWeight: 500 }}>{g.name}</b>{g.vip && <span className="chip" style={{ marginLeft: 6, color: "var(--amber)" }}>★ VIP</span>}<div className="muted">{g.email}</div></td>
              <td><span className={`pill ${s}`}>{label(s)}</span>{g.stopEmails && <div className="muted" style={{ marginTop: 4 }}>no more emails</div>}</td>
              <td>{g.status === "ATTENDING" ? 1 + g.plusOnes : <span className="dim">0</span>}</td>
              <td className="muted">{g.dietary.map((d) => d.label + (d.count > 1 ? ` ×${d.count}` : "")).join(", ") || "—"}</td>
              <td className="muted">{g.invitedAt ? `invited${g.reminders ? ` · ${g.reminders} reminder${g.reminders > 1 ? "s" : ""}` : ""}${g.clarifySent ? " · clarified" : ""}` : "not emailed"}</td></tr>); })}
          </tbody></table></div>}
        </div>
      </div>

      <div className="chat">
        <div className="hd"><Orb state={pending ? "think" : ""} /><div><b>RSVP Agent</b><small>{pending ? "reading a reply…" : `${feed.length} repl${feed.length === 1 ? "y" : "ies"} understood`}</small></div><span className="chip" style={{ marginLeft: "auto" }}>{run.mode === "email" ? "Gmail inbox" : "Playground"}</span></div>
        <div className="feed" ref={feedRef}>
          <div className="agent"><Orb /><div className="body">Invited {G.filter((g) => g.invitedAt).length} of {G.length} guests to <b>{e.event_name}</b>. I'll read every reply, chase silence twice, and seat up to <b>{e.venue_capacity}</b> people. VIPs go first, then everyone else in reply order.</div></div>
          {feed.map((r, i) => { const x = explain(r, r.prevUnclear); return (<div key={i} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="msg guest"><div className="who">{r.g.name} · {r.g.guest_id}{r.g.vip ? " · VIP" : ""} · {ago(r.at)}</div>{r.text || <i className="dim">(empty email)</i>}</div>
            <div className="agent"><Orb state={r.ignored ? "err" : ""} /><div className="body">{x.t}<div className="tags">{x.tags.map((t) => <span key={t} className="chip">{t}</span>)}</div></div></div></div>); })}
          {pending && (<><div className="msg guest"><div className="who">{pending.g?.name} · {pending.g?.guest_id}</div>{pending.text}</div><div className="agent"><Orb state="think" /><div className="body shimmer">Thinking…</div></div></>)}
          {closed && <div className="agent"><Orb state="ok" /><div className="body">The window has closed. I sent the host the final headcount: <b>{run.report?.total}</b> seats{run.report?.escalate?.length ? `, and an escalation for silent VIP${run.report.escalate.length > 1 ? "s" : ""} ${run.report.escalate.join(", ")}` : ""}.</div></div>}
        </div>
        {!closed && (<div className="composer">
          <div className="quick">{QUICK.map((t) => <button key={t} onClick={() => (gid ? send(t) : (setText(t), flash("Pick a guest, then send")))}>{t}</button>)}</div>
          <div style={{ display: "flex", gap: 8, minWidth: 0 }}><select className="input" style={{ width: 150, flex: "none", borderRadius: 14 }} value={gid} onChange={(x) => setGid(x.target.value)}><option value="">Reply as…</option>{G.map((g) => <option key={g.guest_id} value={g.guest_id} disabled={g.stopEmails && g.status === "DECLINED"}>{g.guest_id} · {g.name}</option>)}</select>
            <div className="cbox" style={{ flex: 1, minWidth: 0 }}><input placeholder={target ? `Reply as ${target.name}…` : "Ask the agent… (type a guest's reply)"} value={text} onChange={(x) => setText(x.target.value)} onKeyDown={(x) => x.key === "Enter" && send()} maxLength={2000} /><button className="send" onClick={() => send()} disabled={!!pending} aria-label="Send"><Icon d={I.up} s={15} /></button></div></div>
        </div>)}
      </div>
    </div>

    <div className="grid g2">
      <div className="card"><h3>Outbox</h3><div className="sub" style={{ marginBottom: 6 }}>Every email the agent sent. Subjects always start with [{e.event_id}].</div>
        {!run.outbox.length ? <div className="empty">Nothing sent yet.</div> : <div style={{ maxHeight: 460, overflowY: "auto" }}>{[...run.outbox].reverse().map((o, i) => (<div key={i} className="mail" onClick={() => setOpen(open === i ? null : i)}>
          <div className="ic">{{ invite: "✉", reminder: "↻", clarify: "?", waitlist: "⏸", escalation: "!", final: "✓" }[o.kind] || "•"}</div>
          <div style={{ minWidth: 0, flex: 1 }}><div className="s">{o.subject}</div><div className="muted" style={{ fontSize: 12 }}>to {o.to} · {new Date(o.at).toLocaleTimeString()}</div>{open === i && <pre>{o.text}</pre>}</div></div>))}</div>}
        {run.errors?.length > 0 && <div className="err" style={{ marginTop: 10 }}>{run.errors.length} send error(s), retrying automatically. Latest: {run.errors[run.errors.length - 1].kind} → {run.errors[run.errors.length - 1].to}: {run.errors[run.errors.length - 1].error}</div>}
      </div>
      <div className="card"><div style={{ display: "flex", justifyContent: "space-between" }}><div><h3>Final headcount</h3><div className="sub">What the host receives when the window closes</div></div>{run.report && <button className="btn" onClick={copy}><Icon d={I.copy} s={14} />Copy</button>}</div>
        <div className="report" style={{ marginTop: 12 }}>{run.report ? run.report.text.split("\n").map((l, i) => { const m = l.match(/\| (\w+) \|/); return <div key={i} className={m ? m[1] : ""} style={m ? { background: "none" } : {}}>{l || " "}</div>; }) : <span className="dim">Waiting for the RSVP window to close{left > 0 ? ` (${fmtDur(left)})` : "…"}.{"\n"}Escalations for silent VIPs go out at the same moment.</span>}</div>
      </div>
    </div>
    {toast && <div className="toast">{toast}</div>}
  </>);
}
