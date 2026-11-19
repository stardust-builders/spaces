import { M } from "../Marks";
import { Icon } from "./Icon";
import { KIND_MARK, type AgentKind } from "@/lib/agents";

/** Round agent mark (simple original marks, not official logos). "you" renders as an initial. */
export function AgentIcon({ kind, size = "md", title }: { kind: AgentKind; size?: "sm" | "md" | "lg"; title?: string }) {
  const px = size === "sm" ? 12 : size === "lg" ? 22 : 16;
  return (
    <span className={`agent-ic k-${kind}${size !== "md" ? ` ${size}` : ""}`} title={title} aria-hidden={title ? undefined : true}>
      {kind === "you" ? <Icon name="profile" size={px} strokeWidth={2} /> : kind === "spaces" ? <i className="logo-dot" /> : <M id={KIND_MARK[kind]} size={px} />}
    </span>
  );
}

export function Avatar({ name, email }: { name?: string | null; email?: string | null }) {
  const s = (name || email || "?").trim();
  return <span className="avatar" aria-hidden="true">{s[0]?.toUpperCase()}</span>;
}
