// Parses and validates the uploaded roster workbook. Never throws: returns { ok, errors, event, guests }.
import ExcelJS from "exceljs";

const EMAIL_RE = /^[^\s@<>(),;:"\[\]]+@[^\s@<>(),;:"\[\]]+\.[A-Za-z]{2,}$/;
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_GUESTS = 2000;

export function isEmail(s) { return typeof s === "string" && EMAIL_RE.test(s.trim()); }

// Normalise any ExcelJS cell value to a trimmed string.
export function cellText(v) {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") {
    if (v instanceof Date) return v.toISOString();
    if (v.richText) return v.richText.map((r) => r.text).join("").trim();
    if ("text" in v && v.text !== undefined) return cellText(v.text);
    if ("hyperlink" in v) return String(v.hyperlink).replace(/^mailto:/i, "").trim();
    if ("result" in v) return cellText(v.result);
    if ("error" in v) return "";
    return String(v).trim();
  }
  return String(v).replace(/^mailto:/i, "").replace(/ /g, " ").trim();
}

const norm = (h) => cellText(h).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

const GUEST_ALIASES = {
  guest_id: ["guest_id", "id", "guestid", "guest"],
  name: ["name", "guest_name", "full_name"],
  email: ["email", "email_id", "email_address", "e_mail", "mail"],
  vip: ["vip", "is_vip", "vip_status"],
};
const EVENT_ALIASES = {
  event_id: ["event_id", "eventid", "id"],
  event_name: ["event_name", "name", "event"],
  venue_capacity: ["venue_capacity", "capacity", "max_capacity"],
  host_email: ["host_email", "host", "host_email_id", "report_to", "email"],
  reminder_gap_minutes: ["reminder_gap_minutes", "reminder_gap", "reminder_minutes", "reminder_gap_mins"],
  rsvp_window_minutes: ["rsvp_window_minutes", "rsvp_window", "window_minutes", "rsvp_window_mins"],
};

function rowsOf(ws) {
  const rows = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const vals = [];
    row.eachCell({ includeEmpty: true }, (cell, col) => { vals[col - 1] = cellText(cell.value); });
    for (let i = 0; i < vals.length; i++) if (vals[i] === undefined) vals[i] = "";
    if (vals.some((x) => x !== "")) rows.push(vals);
  });
  return rows;
}

function mapHeader(headerRow, aliases) {
  const idx = {};
  const normed = headerRow.map(norm);
  for (const [key, names] of Object.entries(aliases)) {
    const i = normed.findIndex((h) => names.includes(h));
    if (i >= 0) idx[key] = i;
  }
  return idx;
}

function findHeader(rows, aliases, mustHave) {
  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const idx = mapHeader(rows[r], aliases);
    if (mustHave.every((k) => k in idx)) return { r, idx };
  }
  return null;
}

function parseVip(v) {
  const s = String(v).trim().toLowerCase();
  if (["yes", "y", "true", "1", "vip", "x", "✓", "✔"].includes(s)) return true;
  if (["no", "n", "false", "0", "", "-", "non-vip", "non vip", "na", "n/a"].includes(s)) return false;
  return null;
}

function num(v) {
  // Accept "60", "60.0", "1,200", "60 guests", "15 mins"; reject anything else.
  const s = String(v).trim().replace(/,/g, "").replace(/\s*(guests?|people|pax|seats?|mins?|minutes?|m)\.?$/i, "");
  if (s === "" || !/^-?\d+(\.\d+)?$/.test(s)) return NaN;
  return Number(s);
}

export async function parseWorkbook(buffer, filename = "") {
  const errors = [];
  if (!buffer || buffer.length === 0) return { ok: false, errors: ["The uploaded file is empty."] };
  if (buffer.length > MAX_BYTES) return { ok: false, errors: ["The file is larger than 5 MB. Please upload the event roster template."] };
  // xlsx files are zip archives starting with "PK"
  if (!(buffer[0] === 0x50 && buffer[1] === 0x4b)) {
    return { ok: false, errors: [`"${filename || "The file"}" is not an Excel .xlsx workbook. Please upload the roster using the provided template.`] };
  }
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buffer); } catch {
    return { ok: false, errors: ["The file could not be read as an Excel workbook (it may be corrupt or password-protected)."] };
  }
  const sheets = wb.worksheets.map((ws) => ({ name: ws.name, rows: rowsOf(ws) }));

  // Locate sheets by name first, then by headers.
  let gs = sheets.find((s) => /guest/i.test(s.name));
  let es = sheets.find((s) => /event/i.test(s.name));
  if (!gs) gs = sheets.find((s) => s !== es && findHeader(s.rows, GUEST_ALIASES, ["email"]) && !findHeader(s.rows, EVENT_ALIASES, ["host_email"]));
  if (!es) es = sheets.find((s) => s !== gs && (findHeader(s.rows, EVENT_ALIASES, ["event_id"]) || findHeader(s.rows, EVENT_ALIASES, ["host_email"])));
  if (!gs) errors.push('The "Guests" sheet is missing.');
  if (!es) errors.push('The "Event" sheet is missing.');

  // ---------- Event ----------
  let event = null;
  if (es) {
    const ev = {};
    const allKeys = Object.values(EVENT_ALIASES).flat();
    const vertical = es.rows.filter((r) => allKeys.includes(norm(r[0]))).length >= 3 && es.rows.every((r) => r.filter((c) => c !== "").length <= 2);
    const h = vertical ? null : findHeader(es.rows, EVENT_ALIASES, ["event_id"]) || findHeader(es.rows, EVENT_ALIASES, ["host_email"]) || findHeader(es.rows, EVENT_ALIASES, ["venue_capacity"]);
    if (h) {
      const dataRows = es.rows.slice(h.r + 1);
      if (dataRows.length === 0) errors.push('The "Event" sheet has headers but no event row.');
      if (dataRows.length > 1) errors.push(`The "Event" sheet has ${dataRows.length} event rows; it must contain exactly one event.`);
      const row = dataRows[0] || [];
      for (const k of Object.keys(EVENT_ALIASES)) ev[k] = k in h.idx ? (row[h.idx[k]] ?? "") : "";
    } else {
      // vertical key/value layout
      for (const row of es.rows) {
        const key = norm(row[0]);
        for (const [k, names] of Object.entries(EVENT_ALIASES)) if (names.includes(key) && !(k in ev)) ev[k] = row[1] ?? "";
      }
      if (Object.keys(ev).length === 0) errors.push('The "Event" sheet has no recognisable columns (expected event_id, event_name, venue_capacity, host_email, reminder_gap_minutes, rsvp_window_minutes).');
    }
    const event_id = String(ev.event_id || "").replace(/[\[\]]/g, "").trim();
    const host_email = String(ev.host_email || "").trim();
    const cap = num(ev.venue_capacity ?? "");
    const gap = num(ev.reminder_gap_minutes ?? "");
    const win = num(ev.rsvp_window_minutes ?? "");
    if (!event_id) errors.push("The event has no event_id.");
    if (!host_email) errors.push("The event has no host email (host_email).");
    else if (!isEmail(host_email)) errors.push(`The host email "${host_email}" is not a valid email address.`);
    if (!Number.isFinite(cap)) errors.push(`venue_capacity "${ev.venue_capacity ?? ""}" is missing or not a number.`);
    else if (cap < 1 || !Number.isInteger(cap)) errors.push(`venue_capacity must be a whole number of at least 1 (got ${ev.venue_capacity}).`);
    if (!Number.isFinite(gap)) errors.push(`reminder_gap_minutes "${ev.reminder_gap_minutes ?? ""}" is missing or not a number.`);
    else if (gap <= 0) errors.push("reminder_gap_minutes must be greater than 0.");
    if (!Number.isFinite(win)) errors.push(`rsvp_window_minutes "${ev.rsvp_window_minutes ?? ""}" is missing or not a number.`);
    else if (win <= 0) errors.push("rsvp_window_minutes must be greater than 0.");
    else if (win > 7 * 24 * 60) errors.push("rsvp_window_minutes is longer than 7 days, which doesn't make sense for this event.");
    event = { event_id, event_name: String(ev.event_name || "").trim() || event_id, venue_capacity: cap, host_email, reminder_gap_minutes: gap, rsvp_window_minutes: win };
  }

  // ---------- Guests ----------
  const guests = [];
  if (gs) {
    const h = findHeader(gs.rows, GUEST_ALIASES, ["email"]) || findHeader(gs.rows, GUEST_ALIASES, ["guest_id"]);
    if (!h) errors.push('The "Guests" sheet has no recognisable header row (expected guest_id, name, email, vip).');
    else {
      if (!("email" in h.idx)) errors.push('The "Guests" sheet has no "email" column.');
      if (!("guest_id" in h.idx)) errors.push('The "Guests" sheet has no "guest_id" column.');
      const data = gs.rows.slice(h.r + 1);
      if (data.length === 0) errors.push("The guest list is empty.");
      if (data.length > MAX_GUESTS) errors.push(`The guest list has ${data.length} rows; the maximum is ${MAX_GUESTS}.`);
      const seenIds = new Map(), seenEmails = new Map();
      data.forEach((row, i) => {
        const line = h.r + i + 2; // 1-based sheet row
        const get = (k) => (k in h.idx ? String(row[h.idx[k]] ?? "").trim() : "");
        const id = get("guest_id"), name = get("name"), email = get("email"), vipRaw = get("vip");
        const label = id || name || `row ${line}`;
        if (!id) errors.push(`Row ${line}: guest has no guest_id.`);
        if (!email) errors.push(`Row ${line}: guest ${label} has no email.`);
        else if (!isEmail(email)) errors.push(`Row ${line}: guest ${label} has an invalid email "${email}".`);
        const vip = parseVip(vipRaw);
        if (vip === null) errors.push(`Row ${line}: guest ${label} has an unrecognised VIP value "${vipRaw}" (use Yes or No).`);
        if (id) {
          const k = id.toUpperCase();
          if (seenIds.has(k)) errors.push(`Row ${line}: guest_id ${id} is duplicated (also on row ${seenIds.get(k)}).`);
          else seenIds.set(k, line);
        }
        if (email && isEmail(email)) {
          const k = email.toLowerCase();
          if (seenEmails.has(k)) errors.push(`Row ${line}: email ${email} is used by more than one guest (also row ${seenEmails.get(k)}), so replies could not be told apart.`);
          else seenEmails.set(k, line);
        }
        guests.push({ guest_id: id, name: name || id, email: email.toLowerCase(), vip: !!vip });
      });
    }
  }
  return { ok: errors.length === 0, errors, event, guests };
}
