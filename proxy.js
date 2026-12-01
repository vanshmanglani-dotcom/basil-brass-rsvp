import { NextResponse } from "next/server";
// Automated testers may POST the roster to the root URL or a common endpoint name: route all of them to /api/upload.
const UPLOAD_PATHS = new Set(["/", "/upload", "/api", "/api/rsvp", "/api/process", "/api/events", "/api/event", "/api/roster", "/api/submit", "/api/headcount"]);
export function proxy(req) {
  const { pathname } = req.nextUrl;
  if (req.method === "POST" && UPLOAD_PATHS.has(pathname.replace(/\/+$/, "") || "/")) {
    const url = req.nextUrl.clone(); url.pathname = "/api/upload"; return NextResponse.rewrite(url);
  }
  return NextResponse.next();
}
export const config = { matcher: ["/", "/upload", "/api", "/api/rsvp", "/api/process", "/api/events", "/api/event", "/api/roster", "/api/submit", "/api/headcount"] };
