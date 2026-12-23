"use client";

import { useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { AppMark, OpenLink } from "./steps";

export function ClipboardHandoff({ text, item, destination, href, openLabel, settingsApp, children }: {
  text: string; item: "message" | "instruction"; destination: string;
  href?: string; openLabel?: string; settingsApp?: "claude" | "chatgpt"; children?: ReactNode;
}) {
  const [status, setStatus] = useState<"ready" | "copied" | "failed">("ready");
  const copied = status === "copied";
  const [showText, setShowText] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  const appName = settingsApp === "claude" ? "Claude" : "ChatGPT";

  return <div className={`setup-handoff${settingsApp ? " setup-settings-handoff" : ""}`}>
    {settingsApp && <div className="setup-handoff-art" aria-hidden="true">
      <span className="setup-paper"><i /><i /><i /><i /></span>
      <span className="setup-app-tile"><AppMark app={settingsApp} size={29} />
        {copied && <span className="setup-art-check"><Icon name="check" size={13} /></span>}
      </span>
    </div>}
    <div role="status" className={copied ? "setup-copied" : undefined}>
      {copied && <strong><Icon name="check" size={16} />{item === "instruction" ? "Instruction copied" : "Message copied"}</strong>}
      {settingsApp && <h3>{copied ? `Paste it into ${appName}` : `Help ${appName} remember`}</h3>}
      <p>{copied ? `It’s on your clipboard. ${destination}` : status === "failed"
        ? `Couldn’t copy. Select and copy the ${item} below. ${destination}`
        : `Copy the ${item}. ${destination}`}</p>
    </div>
    {(!copied || showText) && <blockquote className="connect-quote">{text}</blockquote>}
    {copied && children}
    <div className="listed-actions">
      {href && openLabel && (copied || status === "failed") && <OpenLink href={href} primary>{openLabel}</OpenLink>}
      <div className="setup-copy-actions">
        {copied && settingsApp && <button type="button" className="btn btn-ghost" aria-expanded={showText} onClick={() => setShowText((shown) => !shown)}>
          {showText ? "Hide instruction" : "View instruction"}
        </button>}
        <button type="button" onClick={() => void copy()} className={`btn ${copied && href ? "btn-secondary" : "btn-primary"}`}>
          <Icon name="copy" size={15} />{copied ? "Copy again" : `Copy ${item}`}
        </button>
      </div>
    </div>
  </div>;
}
