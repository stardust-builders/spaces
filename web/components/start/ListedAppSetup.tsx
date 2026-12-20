"use client";

import { APP_NAMES, type ConnectApp } from "../../../src/connect-apps";
import { SPACE_INSTRUCTION } from "@/lib/config";
import { CHAT_LINKS, LISTING, PHONE_SETTINGS_LINK, SETTINGS_LINK } from "@/lib/connect";
import { FIRST_IMPORT } from "@/lib/import-prompt";
import { CopyButton } from "@/components/ui/client";
import { NeedHelp, OpenLink, OptionalSteps, Step, Steps, usePhone } from "./steps";

export type ListedApp = "claude" | "chatgpt";
export const isListedApp = (app: ConnectApp | undefined): app is ListedApp =>
  (app === "claude" || app === "chatgpt") && Boolean(LISTING[app]);

const DETAILS = {
  claude: {
    install: <>On the Spaces page, choose <b>Connect</b>.</>,
    chat: <>If Spaces is off, turn it on in the chat’s tools.</>,
    settings: "Settings → Your Claude → Instructions",
  },
  chatgpt: {
    install: <>On the Spaces page, choose <b>Install plugin</b>.</>,
    chat: <>Select Spaces from the <b>+</b> menu or type <b>@Spaces</b>.</>,
    settings: "Settings → Personalization → Custom instructions",
  },
};

const TEST_PROMPT = "What’s saved in my Spaces memory?";

/** Claude and ChatGPT: add Spaces from the app's directory listing, sign in, try it. Same shape as the other apps' panels. */
export function ListedAppSetup({ app, connected, checking, message, email, onOpen, onCheck }: {
  app: ListedApp; connected: boolean; checking: boolean; message?: string; email?: string | null;
  onOpen: () => void; onCheck: () => void;
}) {
  const phone = usePhone();
  const name = APP_NAMES[app];
  const details = DETAILS[app];
  const tryIt = <Step title="Try it in a new chat">
    <p>{details.chat} Then paste this question.</p>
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
  </Step>;

  return <div className="connect-panel" id={`connect-${app}-panel`}>
    {connected ? <Steps>{tryIt}</Steps> : <Steps>
      <Step title={`Add Spaces in ${name}`}>
        <p>{details.install}</p>
        <div className="listed-actions"><OpenLink href={LISTING[app]!} primary onClick={onOpen}>{`Open in ${name}`}</OpenLink></div>
      </Step>
      <Step title="Sign in to Spaces">
        <p>When {name} asks, sign in with {email ? <b>{email}</b> : "the email you use for Spaces"}. Then come back here.</p>
      </Step>
      {tryIt}
    </Steps>}

    {connected && <OptionalSteps>
      <Step title={`Tell ${name} to use Spaces`}>
        <p>Open <b>{details.settings}</b> and add this line to your existing instructions.</p>
        <blockquote className="connect-quote">{SPACE_INSTRUCTION}</blockquote>
        <div className="listed-actions">
          <CopyButton className="btn btn-secondary" text={SPACE_INSTRUCTION} label="Copy line" copiedLabel="Copied" />
          <OpenLink href={(phone ? PHONE_SETTINGS_LINK : SETTINGS_LINK)[app]}>{`Open ${name} settings`}</OpenLink>
        </div>
      </Step>
      <Step title="Bring your context into Spaces">
        <p>Paste this into an existing {name} chat with Spaces on to save a few things worth keeping.</p>
        <div className="listed-actions">
          <CopyButton className="btn btn-secondary" text={FIRST_IMPORT} label="Copy import prompt" copiedLabel="Copied" />
        </div>
        <details className="connect-prompt-preview"><summary>Read the prompt</summary><p>{FIRST_IMPORT}</p></details>
      </Step>
    </OptionalSteps>}

    <NeedHelp>
      <p>Use {email ? <b>{email}</b> : "the email on your Spaces account"} when {name} asks you to sign in to Spaces.</p>
      {connected
        ? <>
          <p>To reconnect, open the Spaces page again. If the connection is stuck, remove Spaces in {name} and add it again.</p>
          <div className="listed-actions"><OpenLink href={LISTING[app]!}>{`Open in ${name}`}</OpenLink></div>
        </>
        : <p>If the app opens without the Spaces page, press and hold <b>Open in {name}</b> and open it in a browser tab.</p>}
      <a href="/docs#manual-setup" className="listed-help">Manual setup</a>
    </NeedHelp>
  </div>;
}
