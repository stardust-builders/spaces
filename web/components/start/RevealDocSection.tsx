"use client";

import { useEffect } from "react";

export function RevealDocSection() {
  useEffect(() => {
    const reveal = () => {
      const hash = location.hash.slice(1);
      if (!["manual-setup", "claude-code-setup", "advanced", "muse"].includes(hash)) return;
      const target = document.getElementById(hash);
      for (let details = target?.closest("details"); details; details = details.parentElement?.closest("details")) {
        details.open = true;
      }
      target?.scrollIntoView();
    };
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, []);
  return null;
}
