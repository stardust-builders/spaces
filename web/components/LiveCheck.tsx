"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CopyButton } from "./Copy";

type Act = {
  agents: { id: string; name: string; lastSeen: string }[];
  calls: { at: string; agent: string; agentId: string; tool: string; ok: boolean }[];
  check: { told: { agent: string; at: string } | null; asked: { agent: string; at: string } | null; done: boolean };
};

const VERB: Record<string, string> = { remember: "saved a note", write: "updated a page", get_context: "read your space", search: "searched your space", read: "opened a page" };
const ago = (iso: string) => { const s = (Date.now() - Date.parse(iso)) / 1000; return s < 60 ? "just now" : s < 3600 ? `${Math.floor(s / 60)}m ago` : `${Math.floor(s / 3600)}h ago`; };

/** Connect step: live list of agent calls + the guided "tell one agent, ask another" check. Polls /api/activity. */
export default function LiveCheck({ initial, topic }: { initial: { id: string; name: string }[]; topic?: string }) {
  const [a, setA] = useState<Act | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    let stop = false, timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try { const r = await fetch("/api/activity", { cache: "no-store" }); if (r.ok) setA(await r.json()); } catch {}
      if (!stop) timer = setTimeout(load, document.hidden ? 15000 : 4000);
    };
    load();
    const t = setInterval(() => tick((n) => n + 1), 30000);
    return () => { stop = true; clearTimeout(timer); clearInterval(t); };
  }, []);
  const agents = a?.agents ?? initial.map((x) => ({ ...x, lastSeen: "" }));
  const c = a?.check;
  const fact = topic ? `For ${topic}: the next milestone is due Friday.` : "I prefer short answers with the key point first.";
  const tell = `Remember this in Spaces: ${fact}`;
  const ask = topic ? `What's the latest on ${topic}? Check Spaces.` : "What do you know about how I like answers? Check Spaces.";
  return (
    <div className="live">
      <div className="status">
        {agents.length
          ? agents.map((x) => <span key={x.id} className="ok">{x.name} connected</span>)
          : <span>No agents connected yet. They&apos;ll show up here after their first call.</span>}
      </div>
      <h3 className="serif">Try it: tell one agent, ask another</h3>
      <ol className="steps">
        <li className={c?.told ? "done" : ""}>
          <div><b>Tell one agent</b>{c?.told && <em> ✓ {c.told.agent} saved it {ago(c.told.at)}</em>}</div>
          <div className="say"><code>{tell}</code><CopyButton className="ocopy" text={tell} label="Copy" /></div>
        </li>
        <li className={c?.done ? "done" : ""}>
          <div><b>Ask a different agent</b>{c?.asked && <em> ✓ {c.asked.agent} picked it up {ago(c.asked.at)}</em>}</div>
          <div className="say"><code>{ask}</code><CopyButton className="ocopy" text={ask} label="Copy" /></div>
        </li>
      </ol>
      {c?.done && <p className="win">It works: your agents now share one memory. <Link href="/space">Open your space →</Link></p>}
      {!!a?.calls.length && (
        <ul className="feedmini" aria-live="polite">
          {a.calls.slice(0, 6).map((x, i) => (
            <li key={x.at + i}><b>{x.agent}</b> {VERB[x.tool] ?? x.tool}{x.ok ? "" : " (failed)"}<time>{ago(x.at)}</time></li>
          ))}
        </ul>
      )}
      {!c?.done && <p className="mut sm" style={{ marginTop: 10 }}>Already set up? <Link href="/space">Go to your space →</Link></p>}
    </div>
  );
}
