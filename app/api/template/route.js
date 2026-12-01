import ExcelJS from "exceljs";
export const runtime = "nodejs";
// Serves the input template (same layout as the brief's BasilBrass_Input_Template.xlsx).
export async function GET() {
  const wb = new ExcelJS.Workbook();
  const g = wb.addWorksheet("Guests"); g.addRow(["guest_id", "name", "email", "vip"]); g.addRow(["G001", "Neha Joshi", "neha.joshi@example.com", "Yes"]);
  const e = wb.addWorksheet("Event"); e.addRow(["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"]); e.addRow(["EV-01", "Annual Client Dinner", 60, "host@example.com", 15, 45]);
  return new Response(Buffer.from(await wb.xlsx.writeBuffer()), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": 'attachment; filename="BasilBrass_Input_Template.xlsx"' } });
}
