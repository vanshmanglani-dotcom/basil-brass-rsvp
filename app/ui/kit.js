"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

export const Icon = ({ d, s = 16 }) => (<svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{d}</svg>);
export const I = {
  grid: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
  cal: <><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M8 2v4M16 2v4M3 10h18" /></>,
  code: <path d="m8 16-4-4 4-4M16 8l4 4-4 4M14 4l-4 16" />,
  file: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></>,
  up: <path d="M12 19V5M5 12l7-7 7 7" />,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
  bolt: <path d="M13 2 4 14h7l-1 8 9-12h-7z" />,
  copy: <><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></>,
  back: <path d="M15 18l-6-6 6-6" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  x: <path d="M18 6 6 18M6 6l12 12" />,
};

export const Logo = () => (<svg width="26" height="26" viewBox="0 0 32 32"><defs><radialGradient id="lg" cx="35%" cy="30%"><stop offset="0" stopColor="#fff" /><stop offset=".5" stopColor="#8a8a95" /><stop offset="1" stopColor="#1a1a1f" /></radialGradient></defs><circle cx="16" cy="16" r="14" fill="url(#lg)" /><path d="M10 17l4 4 8-9" stroke="#0b0b0c" strokeWidth="2.6" fill="none" strokeLinecap="round" /></svg>);

export function Sidebar() {
  const path = usePathname();
  const [h, setH] = useState(null);
  useEffect(() => { fetch("/api/health").then((r) => r.json()).then(setH).catch(() => setH({ ok: false })); }, []);
  const nav = [["/", "Dashboard", I.grid], ["/#events", "Events", I.cal], ["/#api", "API & testing", I.code]];
  return (<aside className="side">
    <div className="brand"><Logo /><div>Basil &amp; Brass<small>RSVP Headcount Agent</small></div></div>
    <a className="btn pri" href="/#upload" style={{ justifyContent: "center" }}><Icon d={I.up} s={15} />New event</a>
    <div className="navlabel">Platform</div>
    {nav.map(([href, label, ic]) => <a key={label} href={href} className={`nav ${(href === "/" ? path === "/" : false) ? "on" : ""}`}><Icon d={ic} />{label}</a>)}
    {path.startsWith("/run/") && <a className="nav on"><Icon d={I.bolt} />Live event</a>}
    <div className="navlabel">Rules the agent follows</div>
    <div style={{ padding: "0 10px", color: "var(--muted)", fontSize: 12.5, lineHeight: 1.7 }}>
      1 invite · max 2 reminders<br />1 clarification for "maybe"<br />Declined / opt-out → silence<br />VIPs seated first, then reply order<br />Never contacts the caterer
    </div>
    <div className="sidecard">
      <div style={{ fontSize: 12, color: "#cfcfd4", marginBottom: 4 }}>System status</div>
      <div className="row"><span><i className={`dot ${h?.db ? "g" : h ? "r" : ""}`} />Database</span><span>{h ? (h.db ? "online" : "offline") : "…"}</span></div>
      <div className="row"><span><i className={`dot ${h?.email === "gmail" ? "g" : h ? "a" : ""}`} />Email</span><span>{h ? (h.email === "gmail" ? "Gmail live" : "simulation") : "…"}</span></div>
      <div className="row"><span><i className={`dot ${h?.ai ? "g" : h ? "a" : ""}`} />Reply reader</span><span>{h ? (h.ai ? "AI + rules" : "rules") : "…"}</span></div>
    </div>
  </aside>);
}

export function Orb({ state = "", size = "" }) { return <div className={`orb ${state} ${size}`} />; }

export function Ring({ pct, label }) {
  const r = 23, c = 2 * Math.PI * r, p = Math.max(0, Math.min(1, pct));
  return (<div className="ring"><svg width="54" height="54"><circle cx="27" cy="27" r={r} stroke="#ffffff12" strokeWidth="4" fill="none" /><circle cx="27" cy="27" r={r} stroke="#fff" strokeWidth="4" fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p)} style={{ transition: "stroke-dashoffset 1s linear" }} /></svg><span>{label}</span></div>);
}

export const fmtDur = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return h ? `${h}h ${m}m` : m ? `${m}m ${String(x).padStart(2, "0")}s` : `${x}s`; };
export const ago = (t) => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`; };
