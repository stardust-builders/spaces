import type { ReactNode } from "react";
import { APP_NAMES, type ConnectApp } from "../../src/connect-apps";
import { MCP_URL } from "@/lib/config";
import { CHATGPT_LINK, CLAUDE_LINK, GROK_LINK, INSTINCT_LINK, LISTING } from "@/lib/connect";
import { CopyField } from "@/components/ui/client";
import { Icon } from "@/components/ui/Icon";
import { IMPORT_ASK } from "../../src/rules";

/** What to type into an app's "add app" form. */
const NAME = "Spaces";
const DESCRIPTION = "My shared memory across AI apps. Save and find notes about my work, plans and preferences.";

function OpenApp({ href, label, primary = true }: { href: string; label: string; primary?: boolean }) {
  const external = href.startsWith("https:");
  return <a className={`btn ${primary ? "btn-primary btn-lg" : "btn-secondary"} connect-open`} href={href}
    target={external ? "_blank" : undefined} rel={external ? "noopener noreferrer" : undefined}>{label}<Icon name="external" size={16} /></a>;
}

function Steps({ children }: { children: ReactNode }) {
  return <ol className="manual-steps">{children}</ol>;
}

function Step({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return <li><b className="manual-step-title">{title}</b>{children}</li>;
}

function Field({ label, text, wrap = false }: { label: string; text: string; wrap?: boolean }) {
  return <div className={`manual-field${wrap ? " is-wrap" : ""}`}><span>{label}</span><CopyField text={text} ariaLabel={`Copy ${label.toLowerCase()}`} /></div>;
}

function Form({ url = "URL", description = false, extra }: { url?: string; description?: boolean; extra?: ReactNode }) {
  return <div className="manual-form">
    <Field label="Name" text={NAME} />
    {description && <Field label="Description" text={DESCRIPTION} wrap />}
    <Field label={url} text={MCP_URL} />
    {extra}
  </div>;
}

const SIGN_IN = <Step title="Sign in to Spaces">
  <p>Save the app. When it asks you to sign in, use the email you use for Spaces.</p>
</Step>;

/** The last step everywhere: a new space starts with what the app already knows, not empty. */
const IMPORT = <Step title="Bring what it already knows">
  <p>In a new chat, say this. It shows you what it found and saves only what you approve.</p>
  <div className="manual-form"><div className="manual-field is-wrap"><CopyField text={IMPORT_ASK} ariaLabel="Copy what to say" /></div></div>
</Step>;

export function ConnectSteps({ app }: { app: ConnectApp }) {
  const listing = app === "claude" || app === "chatgpt" ? LISTING[app] : null;
  if (listing) return (
    <div className="connect-steps">
      <Steps>
        <Step title={`Add Spaces to ${APP_NAMES[app]}`}>
          <OpenApp href={listing} label={`Add to ${APP_NAMES[app]}`} primary={false} />
          <p>Choose <b>Connect</b> and sign in to Spaces.</p>
        </Step>
        {IMPORT}
      </Steps>
      <a className="morelink" href="/docs#manual-setup">Need another way?</a>
    </div>
  );

  switch (app) {
    case "claude":
      return <div className="connect-steps">
        <Steps>
          <Step title="Add Spaces to Claude">
            <OpenApp href={CLAUDE_LINK} label="Add to Claude" primary={false} />
            <p>Follow Claude’s prompts to add Spaces. If asked, choose <b>Sign in now</b>.</p>
          </Step>
          {IMPORT}
        </Steps>
        <small>On your phone, open Claude in your browser to set up.</small>
      </div>;
    case "chatgpt":
      return <div className="connect-steps">
        <Steps>
          <Step title="Open Plugins in ChatGPT"><OpenApp href={CHATGPT_LINK} label="Open ChatGPT" primary={false} /></Step>
          <Step title="Add a new app">
            <p>Choose <b>+</b>, then copy each field into the form.</p>
            <Form url="MCP server URL" description extra={<p className="manual-note">Authentication: <b>OAuth</b></p>} />
          </Step>
          <Step title="Create it and sign in">
            <p>Tick the box to confirm you trust the app, choose <b>Create</b>, then sign in with the email you use for Spaces.</p>
          </Step>
          {IMPORT}
        </Steps>
        <small>If you can’t add an app, your ChatGPT plan or workspace may not allow it.</small>
      </div>;
    case "grok":
      return <div className="connect-steps">
        <Steps>
          <Step title="Open Connectors in Grok"><OpenApp href={GROK_LINK} label="Open Grok" primary={false} /></Step>
          <Step title="Add a custom connector">
            <p>Scroll to the bottom of the list and choose <b>Add a custom connector</b>. Copy each field into the form.</p>
            <Form url="Server URL" extra={<p className="manual-note">Type: <b>Remote HTTPS</b>. Leave HTTP headers and Client ID empty.</p>} />
          </Step>
          <Step title="Add it and sign in">
            <p>Choose <b>Add plugin</b>, then sign in with the email you use for Spaces.</p>
          </Step>
          {IMPORT}
        </Steps>
      </div>;
    case "instinct":
      return <div className="connect-steps">
        <Steps>
          <Step title="Open Settings in Instinct"><OpenApp href={INSTINCT_LINK} label="Open Instinct" primary={false} /></Step>
          <Step title="Add an app">
            <p>Copy each field into the form.</p>
            <Form />
          </Step>
          {SIGN_IN}
          {IMPORT}
        </Steps>
        <small>Some Instinct accounts can’t add apps yet.</small>
      </div>;
    case "claude-code":
      return <div className="connect-steps">
        <Steps>
          <Step title="Add Spaces to Claude Code">
            <OpenApp href="/docs#claude-code-setup" label="See Claude Code setup" primary={false} />
            <p>Follow the guide on the computer where you use Claude Code.</p>
          </Step>
          {IMPORT}
        </Steps>
      </div>;
    case "other":
      return <div className="connect-steps">
        <Steps>
          <Step title="Find where to add an app">
            <p>In your app’s settings, look for <b>Connectors</b>, <b>Apps</b> or <b>MCP servers</b>.</p>
          </Step>
          <Step title="Add Spaces">
            <p>Copy each field into the form.</p>
            <Form description extra={<p className="manual-note">If asked: transport <b>Streamable HTTP</b>, authentication <b>OAuth</b>.</p>} />
          </Step>
          {SIGN_IN}
          {IMPORT}
        </Steps>
        <a className="morelink" href="/docs#manual-setup">See more setup options</a>
      </div>;
  }
}
