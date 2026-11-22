import { APP_NAMES, type ConnectApp } from "../../src/connect-apps";
import { MCP_URL } from "@/lib/config";
import { CHATGPT_LINK, CLAUDE_LINK, CURSOR_LINK, GROK_LINK, INSTINCT_LINK, LISTING } from "@/lib/connect";
import { CopyButton } from "@/components/ui/client";
import { Icon } from "@/components/ui/Icon";

const ADDRESS = <CopyButton text={MCP_URL} label="Copy Spaces address" className="btn btn-secondary" />;

function OpenApp({ href, label }: { href: string; label: string }) {
  return <a className="btn btn-primary btn-lg" href={href} target={href.startsWith("https:") ? "_blank" : undefined}
    rel={href.startsWith("https:") ? "noopener noreferrer" : undefined}>{label}<Icon name="external" size={16} /></a>;
}

export function ConnectSteps({ app }: { app: ConnectApp }) {
  const listing = app === "claude" || app === "chatgpt" ? LISTING[app] : null;
  if (listing) return (
    <div className="connect-steps">
      <OpenApp href={listing} label={`Add to ${APP_NAMES[app]}`} />
      <p>Choose <b>Connect</b> and sign in to Spaces.</p>
      <a className="morelink" href="/docs#manual-setup">Set it up by hand</a>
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
        <OpenApp href={CHATGPT_LINK} label="Open ChatGPT" />
        <p>In <b>Plugins</b>, choose <b>+</b> and add a custom app. Copy the address before opening ChatGPT. Name the app <b>Spaces</b> and paste the address. Follow ChatGPT’s prompts to create it and sign in to Spaces.</p>
        {ADDRESS}
        <small>If you can’t add an app, your plan or workspace may limit access.</small>
      </div>;
    case "grok":
      return <div className="connect-steps">
        <OpenApp href={GROK_LINK} label="Open Grok" />
        <p>Choose <b>New</b>, then <b>Custom</b>. Copy the address before opening Grok. Paste it there and sign in to Spaces when asked.</p>
        {ADDRESS}
      </div>;
    case "instinct":
      return <div className="connect-steps">
        <OpenApp href={INSTINCT_LINK} label="Open Instinct" />
        <p>In <b>Settings</b>, add a connection. Name it <b>Spaces</b>, paste the address below, and sign in.</p>
        {ADDRESS}
        <small>Some Instinct accounts don’t have connections yet.</small>
      </div>;
    case "claude-code":
      return <div className="connect-steps">
        <OpenApp href="/docs#claude-code-setup" label="See Claude Code setup" />
        <p>Follow the guide on the computer where you use Claude Code.</p>
      </div>;
    case "other":
      return <div className="connect-steps">
        <p>Look for a way to add a connection in your app’s settings. Name it <b>Spaces</b>, paste the address below, and sign in.</p>
        {ADDRESS}
        <a className="morelink" href="/docs#manual-setup">See more setup options</a>
      </div>;
  }
}
