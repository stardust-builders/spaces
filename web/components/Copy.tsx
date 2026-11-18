"use client";
import { useState, type ReactNode } from "react";
import { M } from "./Marks";

export function useCopy() {
  const [copied, setCopied] = useState(false);
  return {
    copied,
    copy: async (text: string) => {
      try { await navigator.clipboard.writeText(text); } catch { /* clipboard blocked */ }
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    },
  };
}

export function CopyButton({ text, className, children, label = "Copy" }: { text: string; className?: string; children?: ReactNode; label?: string }) {
  const { copied, copy } = useCopy();
  return (
    <button type="button" className={className} onClick={() => copy(text)} aria-live="polite">
      <M id="copy" size={14} />
      {copied ? "Copied" : label}
      {children}
    </button>
  );
}

export function ConnectPill({ text }: { text: string }) {
  const { copied, copy } = useCopy();
  return (
    <button type="button" className="pill" onClick={() => copy(text)} title="Copy the setup prompt for your coding agent">
      Connect your agent <M id="claude" color="#d9673e" /><M id="openai" /><M id="cube" color="#4a5578" />
      <span className="cp">{copied ? "Copied" : <M id="copy" size={15} />}</span>
    </button>
  );
}
