import type { Metadata } from "next";
import "./globals.css";

/* eslint-disable @next/next/no-css-tags -- Worker-rendered public pages share this static stylesheet. */

export const metadata: Metadata = {
  title: "Focus Community Hub | Local connections. Shared knowledge.",
  description: "Find practical community resources, local support and events in one welcoming place.",
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><head><link rel="stylesheet" href="/focus-hub.css"/></head><body>{children}</body></html>;
}
