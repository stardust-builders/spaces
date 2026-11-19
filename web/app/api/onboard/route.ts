import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { onboard } from "@/lib/spaces";

export const dynamic = "force-dynamic";

const clean = (s: unknown, max: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "");
const AGENTS = ["ChatGPT", "Claude", "Claude Code", "Grok", "Cursor", "Codex", "Other"];

export async function POST(req: NextRequest) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const spaceName = clean(b.spaceName, 80) || "My space";
  const use = ["work", "personal", "both"].includes(b.use) ? b.use : "both";
  const topics = [...new Set((Array.isArray(b.topics) ? b.topics : []).map((t: unknown) => clean(t, 60)).filter(Boolean))].slice(0, 12) as string[];
  const agents = (Array.isArray(b.agents) ? b.agents : []).filter((a: string) => AGENTS.includes(a));
  const about = clean(b.about, 400);
  const name = clean(b.name, 80) || s.name;
  try {
    return NextResponse.json(await onboard(s.accountId, { spaceName, use, topics, agents, about, name }));
  } catch (e) {
    console.error("onboard failed", e);
    return NextResponse.json({ error: "save_failed" }, { status: 500 });
  }
}
