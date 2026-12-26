"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Phones: the demo takes whatever height is left on screen; its 372px layout is scaled to fit (--z). */
export function DemoFit({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => el.style.setProperty("--z", String(Math.min(1, el.clientHeight / 372)));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return <div ref={box} className="lp-demo" role="img" aria-label="ChatGPT saves a fact to Michael's space; later Grok Bot uses it.">{children}</div>;
}
