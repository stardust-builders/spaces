"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";

/** Mount with the row, so existing connections, saved progress and repeat polls stay quiet. */
export function SetupCelebrate({ connected, done }: { connected: boolean; done: boolean }) {
  const previous = useRef({ connected, done });
  const [burst, setBurst] = useState<"connected" | "done" | null>(null);

  useEffect(() => {
    const was = previous.current;
    previous.current = { connected, done };
    const event = done && !was.done ? "done" : connected && !was.connected ? "connected" : null;
    if (!event || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // A poll can finish just after the user switches to the other app.
    const show = () => setBurst(event);
    if (!document.hidden) return show();
    document.addEventListener("visibilitychange", show, { once: true });
    return () => document.removeEventListener("visibilitychange", show);
  }, [connected, done]);

  if (!burst) return null;
  return <span key={burst} className="setup-burst" aria-hidden="true"
    onAnimationEnd={(e) => { if (e.target === e.currentTarget) setBurst(null); }}>
    {Array.from({ length: 10 }, (_, i) => <i key={i} style={{ rotate: `${i * 36 + 10}deg` }} />)}
    <Icon name="check" size={24} />
  </span>;
}
