"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CopyButton } from "./ui/client";
import { Icon } from "./ui/Icon";

export type Act = {
  agents: { id: string; name: string; lastSeen: string }[];
  calls: { at: string; agent: string; agentId: string; tool: string; ok: boolean }[];
  check: { told: { agent: string; at: string } | null; asked: { agent: string; at: string } | null; done: boolean };
};

const VERB: Record<string, string> = { remember: "saved a note", write: "updated a page", get_context: "read your space", search: "searched your space", read: "opened a page" };
const ago = (iso: string) => {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  return s < 60 ? "just now" : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86400)} d ago`;
};
const fresh = (iso?: string | null) => !!iso && Date.now() - Date.parse(iso) < 3600e3;

/** The one /api/activity poller for /start (shared by the connect guide's status row and LiveCheck). */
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

/** Live first-run check: ticks off "tell one agent, ask another" from the shared activity poll. */
export default function LiveCheck({ a, initial, topic }: { a: Act | null; initial: { id: string; name: string }[]; topic?: string }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(t); }, []);
  const agents = a?.agents ?? initial.map((x) => ({ ...x, lastSeen: "" }));
  const c = a?.check;
  const fact = topic ? `For ${topic}: the next milestone is due Friday.` : "I prefer short answers with the key point first.";
  const tell = `Remember this in Spaces: ${fact}`;
  const ask = topic ? `What's the latest on ${topic}? Check Spaces.` : "What do you know about how I like answers? Check Spaces.";
  const step = (done: boolean, n: number, title: string, status: string | null, say: string) => (
    <li className={done ? "done" : ""}>
      <span className="step-n" aria-hidden="true">{done ? <Icon name="check" size={14} strokeWidth={2.4} /> : n}</span>
      <div className="step-b">
        <b>{title}</b>{done && <span className="sr"> (done)</span>}
        {status && <span className="live-status">{status}</span>}
        <div className="say"><code>{say}</code><CopyButton text={say} label="Copy" ariaLabel={`Copy: ${say}`} /></div>
      </div>
    </li>
  );
  return (
    <div className="live" aria-live="polite">
      <p className="mut">Once two agents are connected, tell one something and ask the other.</p>
      {!!agents.length && (
        <div className="live-agents" aria-label="Connected agents">
          {agents.slice(0, 6).map((x) => <span key={x.id} className="chip"><span className="dot dot-ok" />{x.name}</span>)}
        </div>
      )}
      <ol className="steps">
        {step(!!c?.told, 1, "Tell one agent", c?.told ? `${c.told.agent} saved it ${ago(c.told.at)}` : null, tell)}
        {step(!!c?.done, 2, "Ask a different agent", c?.asked ? `${c.asked.agent} picked it up ${ago(c.asked.at)}` : null, ask)}
      </ol>
      {c?.done && fresh(c.asked?.at) && <p className="win"><Icon name="check" size={16} strokeWidth={2.4} />It works: your agents now share one memory.</p>}
      {!!a?.calls.length && (
        <ul className="feedmini" aria-label="Latest requests">
          {a.calls.slice(0, 3).map((x, i) => <li key={x.at + i}><b>{x.agent}</b> {VERB[x.tool] ?? x.tool}{x.ok ? "" : " (failed)"}<time>{ago(x.at)}</time></li>)}
        </ul>
      )}
      <Link className="btn btn-secondary btn-block" href="/space" style={{ marginTop: 16 }}>Go to your space<Icon name="arrowRight" size={16} /></Link>
    </div>
  );
}
