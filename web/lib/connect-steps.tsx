import type { ReactNode } from "react";
import { APP_NAMES, connectOption, type ConnectApp } from "../../src/connect-apps";
import { MCP_URL } from "@/lib/config";
import { CHATGPT_LINK, CLAUDE_ACCOUNT_NOTE, CLAUDE_CODE_COMMAND, CLAUDE_LINK, GEMINI_CONNECTORS_LINK, GEMINI_HELP, GROK_LINK, LISTING, MUSE_CONNECTORS_LINK, MUSE_LINK, MUSE_TEST_PROMPT } from "@/lib/connect";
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

export function MuseTestStep() {
  return <Step title="Try Spaces in a Muse chat">
    <p>Start a new chat in Muse and paste this question. Allow Muse to use Spaces if asked.</p>
    <Field label="Question" text={MUSE_TEST_PROMPT} wrap />
    <OpenApp href={MUSE_LINK} label="Open Muse chat" primary={false} />
  </Step>;
}

export function ConnectSteps({ app: requestedApp, fallbackId }: { app: ConnectApp; fallbackId?: string }) {
  const app = requestedApp === "instinct" ? "other" : connectOption(requestedApp);
  const claudeFallback = app === "claude" && <details id={fallbackId} className="claude-fallback">
    <summary>Using Claude Code with an API key?</summary>
    <p>API-key sessions don’t load your claude.ai connectors. Run this command to add Spaces across your projects.</p>
    <Field label="Command" text={CLAUDE_CODE_COMMAND} wrap />
    <p>In Claude Code, run <code>/mcp</code>, select <b>spaces</b>, then choose <b>Authenticate</b>. Then quit and run <code>claude --continue</code> so Spaces loads.</p>
  </details>;
  const listing = app === "claude" || app === "chatgpt" ? LISTING[app] : null;
  if (listing) return (
    <div className="connect-steps">
      <Steps>
        <Step title="Add Spaces">
          <OpenApp href={listing} label={`Open in ${APP_NAMES[app]}`} primary={false} />
          <p>{app === "chatgpt" ? <>Choose <b>Install plugin</b>, then sign in to Spaces when asked.</>
            : "Add the connector and sign in to Spaces when asked."}</p>
          {app === "claude" && <small>{CLAUDE_ACCOUNT_NOTE}</small>}
        </Step>
      </Steps>
      {claudeFallback}
      <a className="morelink" href="/docs#manual-setup">Need another way?</a>
    </div>
  );

  switch (app) {
    case "claude":
      return <div className="connect-steps">
        <Steps>
          <Step title="Add Spaces to Claude">
            <OpenApp href={CLAUDE_LINK} label="Add to Claude" primary={false} />
            <p>This opens Claude with Spaces filled in. Choose <b>Add</b>, then <b>Connect</b>, and sign in with the email you use for Spaces.</p>
            <small>{CLAUDE_ACCOUNT_NOTE}</small>
          </Step>
        </Steps>
        {claudeFallback}
        <small>On your phone, open Claude in your browser to set up.</small>
      </div>;
    case "chatgpt":
      // Only reached while LISTING.chatgpt is unset. The manual steps live in /docs#manual-setup.
      return <div className="connect-steps">
        <Steps>
          <Step title="Open ChatGPT"><OpenApp href={CHATGPT_LINK} label="Open ChatGPT" primary={false} /></Step>
        </Steps>
        <a className="morelink" href="/docs#manual-setup">See manual setup steps</a>
      </div>;
    case "gemini":
      return <div className="connect-steps">
        <Steps>
          <Step title="Open Connectors in Gemini">
            <OpenApp href={GEMINI_CONNECTORS_LINK} label="Open Gemini Connectors" primary={false} />
            <p>In your browser, choose <b>Create custom app</b> (sometimes labeled <b>Add a custom app</b>).</p>
          </Step>
          <Step title="Add Spaces and sign in">
            <Field label="MCP server URL" text={MCP_URL} wrap />
            <p>Paste the link and choose <b>Next</b>. Review the connection prompts and sign in with your Spaces email. When Gemini asks you to name the app, enter <b>Spaces</b> and choose <b>Connect</b>.</p>
          </Step>
          <Step title="Try a memory in chat">
            <p>Type <b>@</b>, select Spaces, and ask “What’s saved in my space?” Gemini asks for confirmation before saving by default.</p>
          </Step>
        </Steps>
        <small>Google offers custom apps in English for adults in the US with a personal Google Account and Gemini History on.</small>
        <OpenApp href={GEMINI_HELP} label="Google’s requirements" primary={false} />
      </div>;
    case "muse":
      return <div className="connect-steps">
        <Steps>
          <Step title="Open Connectors in Muse">
            <OpenApp href={MUSE_CONNECTORS_LINK} label="Open Muse Connectors" primary={false} />
            <p>In Muse, open <b>Settings → Connectors</b> and choose the option to add a custom MCP server.</p>
          </Step>
          <Step title="Add Spaces and sign in">
            <div className="manual-form">
              <Field label="Name" text={NAME} />
              <Field label="Server URL" text={MCP_URL} wrap />
              <p className="manual-note">If asked, select <b>Streamable HTTP</b> and <b>OAuth</b>.</p>
            </div>
            <p>Save the connector, then sign in with the email you use for Spaces and approve access.</p>
          </Step>
          <MuseTestStep />
        </Steps>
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
    default:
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
        {claudeFallback}
      <a className="morelink" href="/docs#manual-setup">See more setup options</a>
      </div>;
  }
}
