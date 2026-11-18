import type { Metadata } from "next";
import "./globals.css";
import { MarkDefs } from "@/components/Marks";

export const metadata: Metadata = {
  title: "Spaces — one shared space for all your agents",
  description: "Your profile, topics and skills in one shared Markdown space that ChatGPT, Claude, Grok and Cursor all read and write.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <MarkDefs />
        {children}
      </body>
    </html>
  );
}
