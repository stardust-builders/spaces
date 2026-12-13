import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Newsreader } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import "./app.css";
import "./marketing.css";
import "./invites.css";
import { MarkDefs } from "@/components/Marks";
import { ToastProvider, UrlToast } from "@/components/ui/client";

const TITLE = "Spaces · One memory for all your AI apps";
const DESCRIPTION = "Tell one AI app something once, and the others remember it. Notes you can see, fix and take with you.";

// Pages that are public and indexable set their own `alternates.canonical` (the "/" here is the home page's).
export const metadata: Metadata = {
  metadataBase: new URL("https://spacesmem.com"),
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    title: TITLE, description: DESCRIPTION, url: "/", siteName: "Spaces", type: "website",
    images: [{ url: "/logo.png", width: 512, height: 512, alt: "Spaces" }],
  },
  twitter: { card: "summary", title: TITLE, description: DESCRIPTION, images: ["/logo.png"] },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#f6f3ee" };

// Direction 2a type: Newsreader for display, Geist for UI, Geist Mono for codes and rules.
const serif = Newsreader({ subsets: ["latin"], style: ["normal", "italic"], axes: ["opsz"], variable: "--font-serif", display: "swap" });
const sans = Geist({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-sans", display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono", display: "swap" });

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable} ${mono.variable}`}>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <MarkDefs />
        <ToastProvider>
          <Suspense fallback={null}><UrlToast /></Suspense>
          {children}
        </ToastProvider>
      </body>
    </html>
  );
}
