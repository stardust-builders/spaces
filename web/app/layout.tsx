import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import "./globals.css";
import "./app.css";
import "./marketing.css";
import "./invites.css";
import { MarkDefs } from "@/components/Marks";
import { ToastProvider, UrlToast } from "@/components/ui/client";

export const metadata: Metadata = {
  title: "Spaces · One memory for all your AI apps",
  description: "Tell one AI app something once, and the others remember it. Notes you can see, fix and take with you.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#f7f4ee" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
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
