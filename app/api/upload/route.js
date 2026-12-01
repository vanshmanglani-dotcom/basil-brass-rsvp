import { handleUpload } from "../../../lib/runner.js";
import { json } from "../../../lib/http.js";
import { kickLoop } from "../../../lib/loop.js";
import ExcelJS from "exceljs";

// Accept the same data as JSON: { guests: [{guest_id,name,email,vip}], event: {...} | [{...}] }
async function jsonToXlsx(body) {
  const wb = new ExcelJS.Workbook();
  const add = (name, rows) => {
    const ws = wb.addWorksheet(name);
    const list = Array.isArray(rows) ? rows : rows ? [rows] : [];
    if (!list.length) { if (name === "Guests") ws.addRow(["guest_id", "name", "email", "vip"]); return; }
    const cols = [...new Set(list.flatMap((r) => Object.keys(r || {})))];
    ws.addRow(cols); for (const r of list) ws.addRow(cols.map((c) => (r?.[c] ?? "")));
  };
  const g = body.guests ?? body.Guests, e = body.event ?? body.Event;
  if (g !== undefined) add("Guests", g);
  if (e !== undefined) add("Event", e);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
export const runtime = "nodejs"; export const dynamic = "force-dynamic"; export const maxDuration = 300;

export async function OPTIONS() { return new Response(null, { headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "POST,OPTIONS", "access-control-allow-headers": "*" } }); }
export async function GET() { return json({ usage: "POST an .xlsx roster as multipart/form-data (any file field, e.g. 'file') or as the raw request body." }); }

export async function POST(req) {
  try {
    let buf, name = "";
    const ct = req.headers.get("content-type") || "";
    if (ct.includes("multipart/form-data")) {
      const fd = await req.formData();
      const f = fd.get("file") || [...fd.values()].find((v) => typeof v === "object" && v && "arrayBuffer" in v);
      if (!f || typeof f === "string") return json({ ok: false, errors: ["No file was uploaded. Attach the roster .xlsx file."] }, 400);
      buf = Buffer.from(await f.arrayBuffer()); name = f.name || "";
    } else if (ct.includes("application/json")) {
      let body; try { body = await req.json(); } catch { return json({ ok: false, errors: ["The request body is not valid JSON."] }, 400); }
      const b64 = body?.file || body?.data || body?.content || body?.xlsx;
      if (typeof b64 === "string") { buf = Buffer.from(b64.replace(/^data:[^,]*,/, ""), "base64"); name = body.filename || "upload.xlsx"; }
      else if (body && (body.guests || body.Guests || body.event || body.Event)) { buf = await jsonToXlsx(body); name = "upload.json"; }
      else return json({ ok: false, errors: ["JSON body must contain a base64 .xlsx in 'file', or 'guests' and 'event' data."] }, 400);
    } else {
      buf = Buffer.from(await req.arrayBuffer()); name = req.headers.get("x-filename") || "";
    }
    const result = await handleUpload(buf, name);
    if (result.ok) kickLoop(req);
    return json(result, result.ok ? 200 : 400);
  } catch (e) {
    return json({ ok: false, errors: ["Unexpected server error: " + (e?.message || e)] }, 500);
  }
}
