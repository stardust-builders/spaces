"use client";

import { useEffect, useRef, type ReactNode } from "react";

export function DemoMotion({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    if (!ref.current || motion.matches || !("IntersectionObserver" in window)) return;
    const animations: Animation[] = [];
    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        if (!motion.matches) animations.push(target.animate([{ opacity: 0.45 }, { opacity: 1 }], { duration: 150, easing: "ease-out" }));
      }
    }, { threshold: 0.15 });
    const stopMotion = () => { if (motion.matches) animations.forEach((animation) => animation.cancel()); };
    motion.addEventListener("change", stopMotion);
    ref.current.querySelectorAll(".home-message").forEach((message) => observer.observe(message));
    return () => {
      observer.disconnect();
      motion.removeEventListener("change", stopMotion);
      animations.forEach((animation) => animation.cancel());
    };
  }, []);

  return <div ref={ref}>{children}</div>;
}
