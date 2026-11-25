import Link from "next/link";
import { APP_NAMES, type ConnectApp } from "../../../src/connect-apps";
import { ConnectSteps } from "@/lib/connect-steps";
import { CopyButton, CopyField } from "@/components/ui/client";
import { MCP_URL } from "@/lib/config";
import { CLAUDE_CODE_COMMAND, VSCODE_LINK } from "@/lib/connect";
import { RevealDocSection } from "@/components/start/RevealDocSection";

export const metadata = {
  title: "Spaces help",
  description: "Connect your AI apps to Spaces, see what they save, and manage your notes.",
};

const APPS = ["claude", "chatgpt", "cursor", "grok", "instinct", "claude-code", "other"] satisfies ConnectApp[];

export default function Docs() {
  return (
    <div className="legal docs">
      <header className="legal-nav">
        <Link className="logo" href="/"><i aria-hidden="true" />Spaces</Link>
        <Link className="btn btn-secondary" href="/start">Connect an app</Link>
      </header>
      <main id="main">
        <RevealDocSection />
        <article className="md">
          <h1>Spaces help</h1>
          <p>Spaces gives your AI apps one shared memory. When one app saves a note, the others can use it. Open your space anytime to read or change what they saved.</p>
          <nav className="docs-jump" aria-label="On this page">
            <a href="#connect">Connect an app</a>
            <a href="#notes">Your notes</a>
            <a href="#manage">Manage your data</a>
            <a href="#support">Get help</a>
          </nav>

          <section aria-labelledby="connect">
            <h2 id="connect">Connect your AI app</h2>
            <p>Pick your app below. When asked, sign in with the email you use for Spaces.</p>
            {APPS.map((app) => (
              <details key={app} className="docs-disclosure">
                <summary>{APP_NAMES[app]}</summary>
                <ConnectSteps app={app} />
              </details>
            ))}
          </section>

          <section aria-labelledby="notes">
            <h2 id="notes">What gets saved?</h2>
            <p>Spaces keeps short notes about things you want your apps to remember, like a decision or a preference. Notes show which app saved them and when.</p>
            <p>Try asking a connected agent, “Please remember in Spaces that I like meeting notes with action items at the top.” Then ask another connected agent, “What are my preferences for meeting notes?”</p>
            <p>Keep passwords, bank details, ID numbers and medical information out of your notes.</p>
          </section>

          <section aria-labelledby="manage">
            <h2 id="manage">Manage your data</h2>
            <ul>
              <li>Open a note in your space to edit or remove it.</li>
              <li>Go to <strong>Settings → Export</strong> to download a copy of your notes.</li>
              <li>Remove Spaces in your AI app’s settings to disconnect it.</li>
              <li>Go to <strong>Settings → Account</strong> to delete your account.</li>
            </ul>
            <p>We never sell your notes, show you ads, or use your notes to train AI. Read our <Link href="/privacy">privacy policy</Link> and <Link href="/terms">terms</Link>.</p>
          </section>

          <section aria-labelledby="support">
            <h2 id="support">Get help</h2>
            <p>Spaces is free during the invite-only beta. Email <a href="mailto:support@stardust.builders">support@stardust.builders</a> for help with an invite, setup or your account.</p>
          </section>

          <details id="advanced" className="docs-disclosure">
            <summary>For advanced users</summary>
            <p id="manual-setup">Add Spaces as a remote MCP server using Streamable HTTP. Choose OAuth and sign in to Spaces.</p>
            <CopyField text={MCP_URL} label="Copy address" ariaLabel="Copy the Spaces MCP server URL" />
            <ul>
              <li><strong>Claude:</strong> In Customize → Connectors, add a custom web connector and paste the server URL. In a chat, enable Spaces from the + menu.</li>
              <li><strong>ChatGPT:</strong> In Plugins, choose + → Add custom MCP server. Paste the URL, select OAuth, and choose Create as a plugin. In an older workspace, use Settings → Apps → Create and choose Scan Tools. Workspace permissions and plan determine availability. In a chat, select @Spaces.</li>
              <li><strong>Cursor:</strong> Add the server URL in Cursor Settings → Tools &amp; MCP.</li>
              <li><strong>VS Code:</strong> <a href={VSCODE_LINK}>Add to VS Code</a> and sign in.</li>
              <li>Apps that only accept headers can use an <Link href="/space/settings/keys">access key</Link> with <code>Authorization: Bearer spc_…</code>.</li>
            </ul>

            <h3 id="claude-code-setup">Claude Code</h3>
            <p>Run this command to add Spaces across your projects. Then run <code>/mcp</code> in Claude Code, select <strong>spaces</strong>, and choose <strong>Authenticate</strong>.</p>
            <div className="codeblock">
              <pre>{CLAUDE_CODE_COMMAND}</pre>
              <CopyButton text={CLAUDE_CODE_COMMAND} label="Copy command" />
            </div>
            <h3>Available tools</h3>
            <ul>
              <li><code>get_context</code> loads your profile, the notes relevant to the task (each with its id) and your topics.</li>
              <li><code>search</code> finds more when get_context lacks it, or fetches full notes by id.</li>
              <li><code>remember</code> saves one new note. Pass <code>replaces_id</code> when it updates an older one.</li>
            </ul>
          </details>
        </article>
      </main>
    </div>
  );
}
