"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { searchNotes } from "@/app/space/actions";
import { Icon, AgentIcon } from "@/components/ui";
import { ago } from "@/lib/format";
import type { NoteCard } from "@/lib/notes";

type RecentNote = Pick<NoteCard, "id" | "href" | "title" | "topic" | "who" | "at">;
const recentKey = (account: string) => `spaces.recent-notes.${account}`;

function recentNotes(account: string): RecentNote[] {
  try { return JSON.parse(localStorage.getItem(recentKey(account)) ?? "[]"); } catch { return []; }
}

export function RememberNote({ account, note }: { account: string; note: RecentNote }) {
  useEffect(() => {
    const notes = recentNotes(account).filter((item) => item.href !== note.href);
    localStorage.setItem(recentKey(account), JSON.stringify([note, ...notes].slice(0, 5)));
  }, [account, note]);
  return null;
}

function Highlight({ text, query }: { text: string; query: string }) {
  const words = [...new Set(query.match(/[\p{L}\p{N}]+/gu) ?? [])].sort((a, b) => b.length - a.length);
  if (!words.length) return text;
  const match = new RegExp(`(${words.join("|")})`, "giu");
  return text.split(match).map((part, i) => i % 2 ? <strong key={i}>{part}</strong> : part);
}

export function SearchDialog({ account, dialog }: { account: string; dialog: React.RefObject<HTMLDialogElement | null> }) {
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [index, setIndex] = useState(0);
  const [recent, setRecent] = useState<RecentNote[]>([]);
  const [data, setData] = useState<Awaited<ReturnType<typeof searchNotes>> | null>(null);
  const [error, setError] = useState(false);
  const router = useRouter();
  const term = q.trim();

  function show() {
    if (dialog.current?.open) return;
    setQ("");
    setData(null);
    setIndex(0);
    setError(false);
    setRecent(recentNotes(account));
    setOpen(true);
    dialog.current?.showModal();
    input.current?.focus();
  }

  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent) => {
      const editing = e.target instanceof HTMLElement && (e.target.matches("input, textarea, select") || e.target.isContentEditable);
      if (!((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") && !(e.key === "/" && !editing)) return;
      e.preventDefault();
      if (!document.querySelector("dialog[open]")) show();
    };
    const dialogElement = dialog.current;
    const openSearch = () => show();
    window.addEventListener("keydown", key);
    dialogElement?.addEventListener("spaces-search", openSearch);
    return () => {
      window.removeEventListener("keydown", key);
      dialogElement?.removeEventListener("spaces-search", openSearch);
    };
  }, [account, dialog]);

  useEffect(() => {
    if (!open || !term) return;
    let current = true;
    const timer = setTimeout(() => {
      searchNotes(term).then((results) => { if (current) setData(results); })
        .catch(() => { if (current) setError(true); });
    }, 150);
    return () => { current = false; clearTimeout(timer); };
  }, [open, term]);

  const notes = term ? data?.notes ?? [] : recent;
  const topics = term ? data?.topics ?? [] : [];
  const links = [...notes, ...topics];
  function navigate(event: KeyboardEvent<HTMLInputElement>) {
    if (!links.length) return;
    if (["ArrowDown", "ArrowUp"].includes(event.key)) {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next = (index + step + links.length) % links.length;
      setIndex(next);
      document.getElementById(`search-row-${next}`)?.scrollIntoView({ block: "nearest" });
    }
    if (event.key === "Enter") {
      event.preventDefault();
      dialog.current?.close();
      router.push(links[index].href);
    }
  }

  return <dialog className="note-search" ref={dialog} aria-labelledby="search-title" onClose={() => setOpen(false)}
    onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
    <div className="note-search-inner">
      <header>
        <Icon name="search" size={20} />
        <label id="search-title" htmlFor="search-notes" className="sr">Search notes and topics</label>
        <input id="search-notes" ref={input} value={q} onKeyDown={navigate} placeholder="Search your notes"
          role="combobox" aria-autocomplete="list" aria-controls="search-results" aria-expanded={links.length > 0}
          aria-activedescendant={links.length ? `search-row-${index}` : undefined}
          onChange={(event) => { setQ(event.target.value); setData(null); setError(false); setIndex(0); }} />
        <button className="btn btn-ghost btn-icon" type="button" aria-label="Close search" onClick={() => dialog.current?.close()}><Icon name="x" /></button>
      </header>
      {!term && <p className="search-caption">{recent.length ? "Recently opened" : "Find a note by its title or by words in it."}</p>}
      {term && !links.length && <p className="search-caption" role="status">{error ? "Search couldn’t load. Try again."
        : !data ? "Searching…" : "No notes match. Try other words, since your apps may have phrased it differently."}</p>}
      <ul id="search-results" role="listbox" aria-label="Matches">
        {notes.map((note, i) => <li key={note.href} role="option" id={`search-row-${i}`} aria-selected={i === index}>
          <Link href={note.href} onClick={() => dialog.current?.close()}>
            <b><Highlight text={note.title} query={term} /></b>
            {"snippet" in note && typeof note.snippet === "string" && <span className="search-snippet"><Highlight text={note.snippet} query={term} /></span>}
            <small>{note.topic} <span>·</span> <AgentIcon kind={note.who.kind} size="sm" /> {note.who.name} <span>·</span> {ago(note.at)}</small>
          </Link>
        </li>)}
        {topics.map((topic, i) => <li key={topic.href} role="option" id={`search-row-${notes.length + i}`} aria-selected={notes.length + i === index}>
          <Link href={topic.href} onClick={() => dialog.current?.close()}><b><Highlight text={topic.title} query={term} /></b><small>Topic</small></Link>
        </li>)}
      </ul>
    </div>
  </dialog>;
}
