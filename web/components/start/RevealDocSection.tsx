"use client";

import { useEffect } from "react";

export function RevealDocSection() {
  useEffect(() => {
    const reveal = () => {
      const hash = location.hash.slice(1);
      if (!["manual-setup", "claude-code-setup", "advanced"].includes(hash)) return;
      const details = document.querySelector<HTMLDetailsElement>("#advanced");
      if (!details) return;
      details.open = true;
      document.getElementById(hash)?.scrollIntoView();
    };
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, []);
  return null;
}
