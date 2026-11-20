"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

export type Act = {
  agents: { id: string; name: string; lastSeen: string }[];
  calls: { at: string; agent: string; agentId: string; tool: string; ok: boolean }[];
  check: { told: { agent: string; at: string } | null; asked: { agent: string; at: string } | null; done: boolean };
};

/** Poll for agent calls while setup instructions are visible. */
export function useActivity(enabled = true) {
  const [a, setA] = useState<Act | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let stop = false, timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try { const r = await fetch("/api/activity", { cache: "no-store" }); if (r.ok && !stop) setA(await r.json()); } catch {}
      if (!stop) timer = setTimeout(load, document.hidden ? 15000 : 4000);
    };
    load();
    return () => { stop = true; clearTimeout(timer); };
  }, [enabled]);
  return a;
}

export default function LiveCheck() {
  return <Link className="morelink onb-space-link" href="/space">Go to your space <span aria-hidden="true">→</span></Link>;
}
