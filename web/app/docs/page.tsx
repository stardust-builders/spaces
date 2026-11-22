import Link from "next/link";
import { CopyButton, CopyField } from "@/components/ui/client";
import { MCP_URL } from "@/lib/config";
import { CHATGPT_LINK, CHATGPT_PLAN_NOTE, CLAUDE_CODE_COMMAND, CLAUDE_LINK, CURSOR_LINK, GROK_LINK } from "@/lib/connect";

export const metadata = {
  title: "Spaces setup guide",
  description: "Connect Spaces to Claude, ChatGPT, Grok, Cursor, or another MCP client and start using your shared memory.",
};

export default function Docs() {
  return (
    <div className="legal docs">
      <header className="legal-nav">
        <Link className="logo" href="/"><i aria-hidden="true" />Spaces</Link>
        <Link className="btn btn-secondary" href="/start">Set up Spaces</Link>
      </header>
      <main id="main">
        <article className="md">
          <h1>Spaces setup guide</h1>
          <section aria-labelledby="about">
            <h2 id="about">What Spaces is</h2>
            <p>Spaces gives your AI apps one shared memory. A note saved in Claude can help ChatGPT or Cursor pick up where you left off. Notes are organized into topics, and you can see and edit everything in your space in the web app.</p>
          </section>
          <nav className="docs-jump" aria-label="On this page">
            <a href="#connect">Connect</a>
            <a href="#tools">Tools</a>
            <a href="#examples">Examples</a>
            <a href="#privacy">Privacy</a>
            <a href="#faq">FAQ</a>
          </nav>

          <section aria-labelledby="connect">
            <h2 id="connect">Connect your AI app</h2>
            <p>Sign in with your Spaces beta account when your app asks. For manual setup, use this server URL.</p>
            <CopyField text={MCP_URL} label="Copy URL" ariaLabel="Copy the Spaces MCP server URL" />

            <h3>Claude</h3>
            <p>Set up Spaces on Claude web or desktop, then use the same Claude account on mobile.</p>
            <a className="btn btn-secondary" href={CLAUDE_LINK}>Add to Claude</a>
            <ol>
              <li>Open the prefilled form, review the connection details, and add Spaces.</li>
              <li>For manual setup, go to <strong>Customize → Connectors</strong> and add a custom web connector. Name it <strong>Spaces</strong> and paste the server URL above.</li>
              <li>Choose <strong>Connect</strong> and sign in to Spaces. In a chat, open <strong>+ → Connectors</strong> and enable Spaces.</li>
            </ol>

            <h3>ChatGPT</h3>
            <ol>
              <li>On the web, open <a href={CHATGPT_LINK}>ChatGPT Plugins</a> and choose <strong>+ → Add custom MCP server</strong>.</li>
              <li>Name it <strong>Spaces</strong>, paste the server URL, and choose <strong>OAuth</strong>. Review the permissions and select <strong>Create as a plugin</strong>.</li>
              <li>Sign in to Spaces. In a chat, type <strong>@Spaces</strong> and select it.</li>
            </ol>
            <p>{CHATGPT_PLAN_NOTE} An official Spaces listing is coming.</p>

            <h3>Grok</h3>
            <p>At <a href={GROK_LINK}>grok.com/connectors</a>, choose <strong>New Connector → Custom</strong>. Name it <strong>Spaces</strong>, paste the server URL, and sign in with OAuth. Then ask Grok to use Spaces in a chat.</p>

            <h3>Cursor</h3>
            <p>On a computer with Cursor installed, open the link, confirm the install, and sign in to Spaces when prompted. Try it in Cursor&apos;s Agent chat.</p>
            <a className="btn btn-secondary" href={CURSOR_LINK}>Add to Cursor</a>
            <p>For manual setup, add the server URL in <strong>Cursor Settings → Tools &amp; MCP</strong>.</p>

            <h3>Claude Code</h3>
            <p>Run this command in your terminal to add Spaces across your projects.</p>
            <div className="codeblock">
              <pre>{CLAUDE_CODE_COMMAND}</pre>
              <CopyButton text={CLAUDE_CODE_COMMAND} label="Copy command" />
            </div>
            <p>In Claude Code, run <code>/mcp</code>, select <strong>spaces</strong>, and choose <strong>Authenticate</strong> to sign in.</p>

            <h3>Other MCP clients</h3>
            <p>Add a remote MCP server using <strong>Streamable HTTP</strong> and the server URL above. Select <strong>OAuth</strong> and sign in to Spaces.</p>
          </section>

          <section aria-labelledby="tools">
            <h2 id="tools">What the tools do</h2>
            <ul>
              <li><code>get_context</code> · <strong>Read only.</strong> Load your profile and the notes most relevant to the task.</li>
              <li><code>search</code> · <strong>Read only.</strong> Find notes by keyword or topic.</li>
              <li><code>read</code> · <strong>Read only.</strong> Open a note and see its current revision.</li>
              <li><code>remember</code> · <strong>Writes.</strong> Save a decision, preference, or fact as a short note.</li>
              <li><code>write</code> · <strong>Writes.</strong> Create or edit documents and topics. Can replace content or archive a document.</li>
            </ul>
          </section>

          <section aria-labelledby="examples">
            <h2 id="examples">Example prompts</h2>
            <ul>
              <li>“Check Spaces for my preferences before writing this email.”</li>
              <li>“Find the last decision we saved about the website launch.”</li>
              <li>“Remember that I prefer meeting notes with action items at the top.”</li>
              <li>“Update the launch overview in Spaces with the new timeline we just agreed on.”</li>
            </ul>
          </section>

          <section aria-labelledby="privacy">
            <h2 id="privacy">Privacy at a glance</h2>
            <ul>
              <li>Spaces stores the notes you or your authorized apps send, along with their revision history.</li>
              <li>Connected apps can receive content they request under your authorization. Their own privacy policies apply.</li>
              <li>We use essential sign-in cookies. We do not sell personal data, use it for ads, or train AI models on your notes.</li>
              <li>Keep sensitive information such as health records, passwords, and government IDs out of Spaces.</li>
              <li>You can export your notes, disconnect apps, revoke keys, and request account deletion.</li>
            </ul>
            <p><Link href="/privacy">Read the Privacy Policy</Link> and <Link href="/terms">Terms of Service</Link>.</p>
          </section>

          <section aria-labelledby="faq">
            <h2 id="faq">FAQ</h2>
            <h3>Is Spaces free?</h3>
            <p>Yes. Spaces is a free, invite-only beta.</p>
            <h3>Can I delete my data?</h3>
            <p>Yes. Use the delete controls in your space, delete your account from <strong>Settings → Account</strong>, or email support. To keep a copy, export your notes first from <strong>Settings → Export</strong>.</p>
            <h3>Which apps work with Spaces?</h3>
            <p>Claude, ChatGPT, Grok, Cursor, Claude Code, and other clients with remote MCP over Streamable HTTP and OAuth. Your app&apos;s plan or workspace settings may affect access.</p>
          </section>

          <section aria-labelledby="support">
            <h2 id="support">Support</h2>
            <p>Email <a href="mailto:michaelimas98@gmail.com">michaelimas98@gmail.com</a> for help with setup or your account.</p>
          </section>
        </article>
      </main>
    </div>
  );
}
