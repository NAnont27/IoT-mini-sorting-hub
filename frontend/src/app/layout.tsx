import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sorting Hub",
  description: "ศูนย์ควบคุมและติดตามระบบคัดแยกพัสดุ Mini Sorting Hub",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

// D032: light by default; the saved choice is applied before first paint to avoid a flash.
const themeScript = "try{if(localStorage.getItem('theme')==='dark')document.documentElement.dataset.theme='dark'}catch(e){}";

export default function RootLayout({ children }: { children: ReactNode }) {
  // suppressHydrationWarning: the theme script sets data-theme on <html>, and browser extensions
  // (e.g. Grammarly) add data-* attributes to <body> before React hydrates.
  return (
    <html lang="th" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font -- app-wide fonts in the root layout */}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anuphan:wght@400;500;600&family=Bai+Jamjuree:wght@500;600&display=swap" />
      </head>
      <body suppressHydrationWarning><AppShell>{children}</AppShell></body>
    </html>
  );
}
