"use client";

import { APP_NAMES, type ConnectApp } from "../../../src/connect-apps";
import { LISTING } from "@/lib/connect";
import { NeedHelp, OpenLink, SetupCard } from "./steps";

export type ListedApp = "claude" | "chatgpt";
export const isListedApp = (app: ConnectApp | undefined): app is ListedApp =>
  (app === "claude" || app === "chatgpt") && Boolean(LISTING[app]);

const HOW = { claude: "Choose Connect, then sign in.", chatgpt: "Install, then sign in." };

/** Claude and ChatGPT, step 1: add Spaces from the app's directory listing. The checklist notices the connection. */
export function ListedConnect({ app, checking, started, message, email, onOpen, onCheck }: {
  app: ListedApp; checking: boolean; started: boolean; message?: string; email?: string | null;
  onOpen: () => void; onCheck: () => void;
}) {
  const name = APP_NAMES[app];
  return <>
    <SetupCard title={`Add Spaces to ${name}`}>
      <p>{HOW[app]}</p>
      <div className="listed-actions">
        <OpenLink href={LISTING[app]!} primary onClick={onOpen}>{`Open ${name}`}</OpenLink>
        {started && <button className="btn btn-secondary" type="button" disabled={checking} onClick={onCheck}>
          {checking ? "Checking…" : "Check connection"}
        </button>}
      </div>
      {message && <p className="listed-feedback" role="status">{message}</p>}
    </SetupCard>
    <NeedHelp>
      <p>Sign in with {email ? <b>{email}</b> : "the email on your Spaces account"}.</p>
      <p>If the app opens without the Spaces page, press and hold <b>Open {name}</b> and open it in a browser tab.</p>
      <a href="/docs#manual-setup" className="listed-help">Manual setup</a>
    </NeedHelp>
  </>;
}
