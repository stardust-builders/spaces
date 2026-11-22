import { APP_NAMES, type ConnectApp } from "../../src/connect-apps";
import { MCP_URL } from "@/lib/config";
import { CHATGPT_LINK, CLAUDE_LINK, CURSOR_LINK, GROK_LINK, INSTINCT_LINK, LISTING } from "@/lib/connect";
import { CopyButton } from "@/components/ui/client";
import { Icon } from "@/components/ui/Icon";

const ADDRESS = <CopyButton text={MCP_URL} label="Copy Spaces link" className="btn btn-secondary" />;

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
        <OpenApp href={CHATGPT_LINK} label="Open ChatGPT" />
        <p>In ChatGPT, open <b>Plugins</b>, choose <b>+</b>, and add an app named <b>Spaces</b>. Paste the Spaces link we copied for you, then sign in to Spaces when asked.</p>
        {ADDRESS}
        <small>If you can’t add an app, your ChatGPT plan or workspace may not allow it.</small>
      </div>;
    case "grok":
      return <div className="connect-steps">
        <OpenApp href={GROK_LINK} label="Open Grok" />
        <p>In Grok, add a new app and choose <b>Custom</b>. Paste the Spaces link we copied for you, then sign in to Spaces when asked.</p>
        {ADDRESS}
      </div>;
    case "instinct":
      return <div className="connect-steps">
        <OpenApp href={INSTINCT_LINK} label="Open Instinct" />
        <p>In <b>Settings</b>, add an app named <b>Spaces</b>. Paste the Spaces link below, then sign in.</p>
        {ADDRESS}
        <small>Some Instinct accounts can’t add apps yet.</small>
      </div>;
    case "claude-code":
      return <div className="connect-steps">
        <OpenApp href="/docs#claude-code-setup" label="See Claude Code setup" />
        <p>Follow the guide on the computer where you use Claude Code.</p>
      </div>;
    case "other":
      return <div className="connect-steps">
        <p>In your app’s settings, look for a way to add an app. Name it <b>Spaces</b>, paste the Spaces link below, and sign in.</p>
        {ADDRESS}
        <a className="morelink" href="/docs#manual-setup">See more setup options</a>
      </div>;
  }
}
