import type { ReactNode } from "react";
import { APP_NAMES, type ConnectApp } from "../../src/connect-apps";
import { MCP_URL } from "@/lib/config";
import { CHATGPT_LINK, CLAUDE_LINK, CURSOR_LINK, GROK_LINK, INSTINCT_LINK, LISTING } from "@/lib/connect";
import { CopyField } from "@/components/ui/client";
import { Icon } from "@/components/ui/Icon";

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

export function ConnectSteps({ app }: { app: ConnectApp }) {
  const listing = app === "claude" || app === "chatgpt" ? LISTING[app] : null;
  if (listing) return (
    <div className="connect-steps">
      <OpenApp href={listing} label={`Add to ${APP_NAMES[app]}`} />
      <p>Choose <b>Connect</b> and sign in to Spaces.</p>
      <a className="morelink" href="/docs#manual-setup">Need another way?</a>
    </div>
  );

  switch (app) {
    case "claude":
      return <div className="connect-steps">
        <OpenApp href={CLAUDE_LINK} label="Add to Claude" />
        <p>Follow Claude’s prompts to add Spaces. If asked, choose <b>Sign in now</b>.</p>
        <small>On your phone, open Claude in your browser to set up.</small>
      </div>;
    case "cursor":
      return <div className="connect-steps">
        <OpenApp href={CURSOR_LINK} label="Add to Cursor" />
        <p>In Cursor, confirm the install, then sign in to Spaces when asked.</p>
        <small>Open this on the computer where you use Cursor.</small>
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
        </Steps>
        <small>Some Instinct accounts can’t add apps yet.</small>
      </div>;
    case "claude-code":
      return <div className="connect-steps">
        <OpenApp href="/docs#claude-code-setup" label="See Claude Code setup" />
        <p>Follow the guide on the computer where you use Claude Code.</p>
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
        </Steps>
        <a className="morelink" href="/docs#manual-setup">See more setup options</a>
      </div>;
  }
}
