import "./globals.css";
import { Sidebar } from "./ui/kit.js";
export const metadata = { title: "Basil & Brass – RSVP Headcount Agent", description: "Upload a guest list, get a reliable headcount and dietary summary." };
export default function RootLayout({ children }) {
  return (<html lang="en"><body><div className="shell"><Sidebar /><main className="main">{children}</main></div></body></html>);
}
