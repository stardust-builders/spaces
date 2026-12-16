"use client";

import { APP_NAMES, type ConnectApp } from "../../../src/connect-apps";
import { SPACE_INSTRUCTION } from "@/lib/config";
import { CHAT_LINKS, LISTING, SETTINGS_LINK } from "@/lib/connect";
import { FIRST_IMPORT } from "@/lib/import-prompt";
import { Icon } from "@/components/ui/Icon";
import { CopyButton } from "@/components/ui/client";

export type ListedApp = "claude" | "chatgpt";
export const isListedApp = (app: ConnectApp | undefined): app is ListedApp =>
  (app === "claude" || app === "chatgpt") && Boolean(LISTING[app]);

const DETAILS = {
  claude: {
    install: <>Add the connector and sign in to Spaces when asked.</>,
    chat: <>If Spaces is off, turn it on in the chat’s tools.</>,
    settings: "Settings → Your Claude → Personal preferences",
  },
  chatgpt: {
    install: <>Choose <b>Install plugin</b>, then sign in to Spaces when asked.</>,
    chat: <>Select Spaces from the <b>+</b> menu or type <b>@Spaces</b>.</>,
    settings: "Settings → Personalization → Custom instructions",
  },
};

const TEST_PROMPT = "What’s saved in my Spaces memory?";

function OpenLink({ href, children, primary = false, onClick }: {
  href: string; children: string; primary?: boolean; onClick?: () => void;
}) {
  return <a className={`btn ${primary ? "btn-primary" : "btn-secondary"}`} href={href}
    target="_blank" rel="noopener noreferrer" onClick={onClick}>
    {children}<Icon name="external" size={14} />
  </a>;
}

export function ListedAppSetup({ app, connected, started, checking, message, email, onOpen, onCheck }: {
  app: ListedApp; connected: boolean; started: boolean; checking: boolean; message?: string; email?: string | null;
  onOpen: () => void; onCheck: () => void;
}) {
  const name = APP_NAMES[app];
  const details = DETAILS[app];
  const tryChat = <>
    <p>{details.chat} Paste this question into a new chat.</p>
    <div className="listed-copy">
      <span>{TEST_PROMPT}</span>
      <CopyButton className="btn btn-secondary" text={TEST_PROMPT} label="Copy question" copiedLabel="Copied" />
    </div>
    <div className="listed-actions">
      <OpenLink href={CHAT_LINKS[app]} primary={connected}>{`Open ${name} chat`}</OpenLink>
      {!connected && <button className="btn btn-secondary" type="button" disabled={checking} onClick={onCheck}>
        {checking ? "Checking…" : "Check connection"}
      </button>}
    </div>
    {!connected && message && <p className="listed-feedback" role="status">{message}</p>}
  </>;
  return <div className="listed-setup" id={`connect-${app}-panel`}>
    {!connected && <section className="listed-step">
      <p>{details.install} Then return here.</p>
      <div className="listed-actions">
        <OpenLink href={LISTING[app]!} primary onClick={onOpen}>{`Open in ${name}`}</OpenLink>
      </div>
    </section>}

    {connected || started ? <section className="listed-step">
      <h2>Try Spaces in chat</h2>
      {tryChat}
    </section> : <details className="listed-detail">
      <summary>Already installed Spaces?<Icon name="chevronDown" size={14} /></summary>
      <div className="listed-step">{tryChat}</div>
    </details>}

    {connected && <details className="listed-detail">
      <summary>Add an instruction <span>Optional</span><Icon name="chevronDown" size={14} /></summary>
      <div className="listed-step">
        <p>Open <b>{details.settings}</b> and add this to your existing instructions.</p>
        <blockquote>{SPACE_INSTRUCTION}</blockquote>
        <div className="listed-actions">
          <CopyButton className="btn btn-secondary" text={SPACE_INSTRUCTION} label="Copy instruction" copiedLabel="Copied" />
          <OpenLink href={SETTINGS_LINK[app]}>{`Open ${name} settings`}</OpenLink>
        </div>
      </div>
    </details>}

    {connected && <details className="listed-detail">
      <summary>Save from an existing chat <span>Optional</span><Icon name="chevronDown" size={14} /></summary>
      <div className="listed-step">
        <p>Paste this into an existing chat with Spaces enabled to save a few things worth keeping.</p>
        <div className="listed-actions">
          <CopyButton className="btn btn-secondary" text={FIRST_IMPORT} label="Copy import prompt" copiedLabel="Copied" />
        </div>
        <details className="connect-prompt-preview"><summary>Read the prompt</summary><p>{FIRST_IMPORT}</p></details>
      </div>
    </details>}

    <details className="listed-detail">
      <summary>{connected ? "Reconnect or get help" : "Connection help"}<Icon name="chevronDown" size={14} /></summary>
      <div className="listed-step">
        <p>Use {email ? <b>{email}</b> : "the email on your Spaces account"} when {name} asks you to sign in to Spaces.</p>
        {connected && <>
          <p>To reconnect, open the listing in your browser. If the connection is stuck, remove Spaces in {name} and add it again.</p>
          <div className="listed-actions"><OpenLink href={LISTING[app]!}>{`Open in ${name}`}</OpenLink></div>
        </>}
        {!connected && <p>If the app opens without setup, press and hold the listing link and open it in a browser tab.</p>}
        <a href="/docs#manual-setup" className="listed-help">Manual setup</a>
      </div>
    </details>
  </div>;
}
