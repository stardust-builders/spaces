import type { Metadata } from "next";
import { Hero } from "@/components/home/Hero";
import { getSession } from "@/lib/session";
import "./landing.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Spaces · One memory for all your AI apps",
  description: "Say it once. Every AI remembers. One shared memory for all your AI agents.",
};

export default async function Landing({ searchParams }: { searchParams: Promise<{ deleted?: string; auth_error?: string }> }) {
  const [session, query] = await Promise.all([getSession().catch(() => null), searchParams]);
  return <>
    {query.deleted && <p className="lp-flash" role="status">Your account and everything in it was deleted.</p>}
    {query.auth_error && <p className="lp-flash lp-flash-error" role="alert">Sign-in didn&apos;t complete. Please try again.</p>}
    <Hero signedIn={Boolean(session)} />
  </>;
}
