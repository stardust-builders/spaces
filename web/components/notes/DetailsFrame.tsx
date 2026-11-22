"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";

type Panel = "details" | "history" | "related";
const DETAILS_KEY = "spaces.note-details";

export function LocalTime({ iso }: { iso: string }) {
  const [text, setText] = useState(() => iso.slice(0, 16).replace("T", " · ") + " UTC");
  useEffect(() => {
    const format = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
    setText(format.format(new Date(iso)));
  }, [iso]);
  return <time dateTime={iso}>{text}</time>;
}

export function DetailsFrame({ article, details, history, related, showDetails }: {
  article: ReactNode; details: ReactNode; history: ReactNode; related: ReactNode; showDetails: boolean;
}) {
  const [open, setOpen] = useState(showDetails);
  const [screen, setScreen] = useState<Panel>("details");
  useEffect(() => {
    const desktop = matchMedia("(min-width: 1280px)");
    function update() { setOpen(showDetails || (desktop.matches && localStorage.getItem(DETAILS_KEY) !== "closed")); }
    update();
    desktop.addEventListener("change", update);
    return () => desktop.removeEventListener("change", update);
  }, [showDetails]);

  function toggle(next: boolean) {
    if (matchMedia("(min-width: 1280px)").matches) localStorage.setItem(DETAILS_KEY, next ? "open" : "closed");
    setScreen("details");
    setOpen(next);
  }

  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape" && !matchMedia("(min-width: 1280px)").matches
      && !document.querySelector("dialog[open]")) setOpen(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);

  return <div className={`note-detail-layout${open ? " details-open" : ""}`}>
    <article className="note-article">
      <div className="note-article-content">{article}</div>
      <button className="btn btn-ghost btn-icon details-toggle" type="button" aria-label={open ? "Hide details" : "Show details"} title="Details"
        aria-expanded={open} aria-controls="note-details" onClick={() => toggle(!open)}><Icon name="info" size={21} /></button>
    </article>
    {open && <>
      <button className="details-backdrop" type="button" onClick={() => toggle(false)} aria-label="Close details" />
      <aside className="note-details" id="note-details" aria-label="Note details" data-screen={screen}>
        <header>
          {screen !== "details" && <button className="btn btn-ghost btn-icon detail-screen-back" type="button" aria-label="Back to details" onClick={() => setScreen("details")}><Icon name="chevronLeft" /></button>}
          <h2>{screen === "details" ? "Details" : screen === "history" ? "History" : "Related notes"}</h2>
          <button className="btn btn-ghost btn-icon" type="button" aria-label="Close details panel" onClick={() => toggle(false)}><Icon name="x" size={16} /></button>
        </header>
        <div className="details-meta">{details}</div>
        <nav className="detail-screen-nav" aria-label="More note details">
          <button className="btn btn-secondary" type="button" onClick={() => setScreen("history")}>History<Icon name="chevronRight" /></button>
          <button className="btn btn-secondary" type="button" onClick={() => setScreen("related")}>Related notes<Icon name="chevronRight" /></button>
        </nav>
        <section className="details-history" aria-label="History">{history}</section>
        <section className="details-related" aria-label="Related notes">{related}</section>
      </aside>
    </>}
  </div>;
}
