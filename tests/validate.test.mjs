import test from "node:test"; import assert from "node:assert";
import ExcelJS from "exceljs"; import { parseWorkbook } from "../lib/validate.js";
async function book(sheets) { const wb = new ExcelJS.Workbook(); for (const [n, rows] of Object.entries(sheets)) { const ws = wb.addWorksheet(n); rows.forEach((r) => ws.addRow(r)); } return Buffer.from(await wb.xlsx.writeBuffer()); }
const EH = ["event_id","event_name","venue_capacity","host_email","reminder_gap_minutes","rsvp_window_minutes"], GH = ["guest_id","name","email","vip"];
const ev = [EH, ["EV-01","Dinner",60,"host@example.com",15,45]];
test("valid", async () => { const r = await parseWorkbook(await book({ Guests: [GH, ["G001","Neha","Neha.Joshi@example.com","Yes"], ["G002","A","a@b.co","No"]], Event: ev })); assert.ok(r.ok, r.errors.join()); assert.equal(r.guests[0].email, "neha.joshi@example.com"); assert.equal(r.event.venue_capacity, 60); });
const bad = async (s, re) => { const r = await parseWorkbook(await book(s)); assert.ok(!r.ok); assert.ok(r.errors.some((e) => re.test(e)), r.errors.join(" | ")); };
test("missing guests sheet", () => bad({ Event: ev }, /Guests" sheet is missing/));
test("missing event sheet", () => bad({ Guests: [GH, ["G001","N","n@x.com","No"]] }, /Event" sheet is missing/));
test("empty guests", () => bad({ Guests: [GH], Event: ev }, /guest list is empty/));
test("no email", () => bad({ Guests: [GH, ["G001","N","","No"]], Event: ev }, /has no email/));
test("bad email", () => bad({ Guests: [GH, ["G001","N","nope","No"]], Event: ev }, /invalid email/));
test("no host", () => bad({ Guests: [GH, ["G001","N","n@x.com","No"]], Event: [EH, ["EV-01","D",60,"",15,45]] }, /no host email/));
test("dup id", () => bad({ Guests: [GH, ["G001","N","n@x.com","No"], ["G001","M","m@x.com","No"]], Event: ev }, /duplicated/));
test("bad cap", () => bad({ Guests: [GH, ["G001","N","n@x.com","No"]], Event: [EH, ["EV-01","D","abc","h@x.com",15,45]] }, /venue_capacity/));
test("not xlsx", async () => { const r = await parseWorkbook(Buffer.from("hello,world")); assert.ok(!r.ok); });
test("empty file", async () => { const r = await parseWorkbook(Buffer.alloc(0)); assert.ok(!r.ok); });
