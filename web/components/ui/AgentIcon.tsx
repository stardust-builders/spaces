import { M } from "../Marks";
import { Icon } from "./Icon";
import { BrandLogo, isBrandApp, SpacesMark } from "../Brand";
import { KIND_MARK, type AgentKind } from "@/lib/agents";

/** Round agent mark: the app's logo, "you" as a person glyph, anything else as a plug. `px` overrides the logo size; `bare` drops the disc. */
export function AgentIcon({ kind, size = "md", title, px, bare }: { kind: AgentKind; size?: "sm" | "md" | "lg"; title?: string; px?: number; bare?: boolean }) {
  const logo = px ?? (size === "sm" ? 12 : size === "lg" ? 22 : 16);
  return (
    <span className={`agent-ic k-${kind}${bare ? " bare" : size !== "md" ? ` ${size}` : ""}`} title={title} aria-hidden={title ? undefined : true}>
      {kind === "you" ? <Icon name="profile" size={logo} strokeWidth={2} /> : kind === "spaces" ? <SpacesMark size={logo <= 12 ? 12 : logo <= 16 ? 16 : 20} />
        : isBrandApp(kind) ? <BrandLogo app={kind} size={logo} /> : <M id={KIND_MARK[kind]} size={logo} />}
    </span>
  );
}

export function Avatar({ name, email }: { name?: string | null; email?: string | null }) {
  const s = (name || email || "?").trim();
  return <span className="avatar" aria-hidden="true">{s[0]?.toUpperCase()}</span>;
}
