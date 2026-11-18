import { requireCtx } from "@/lib/space";
import { deleteAccount, renameSpace } from "../actions";

export default async function Settings() {
  const c = await requireCtx();
  return (
    <div className="wrap">
      <header className="ph1"><h1 className="serif">Settings &amp; export</h1></header>
      <section className="doc"><div className="dh"><h2 className="serif">Space name</h2></div>
        <form action={renameSpace} className="inline">
          <input type="hidden" name="back" value="/space/settings" />
          <input name="name" className="field" defaultValue={c.spaceName} maxLength={80} />
          <button className="obtn">Save</button>
        </form>
      </section>
      <section className="doc"><div className="dh"><h2 className="serif">Export</h2></div>
        <p className="mut">Download everything as plain Markdown files in a zip: profile, topics (overview, log, artifacts), skills, with frontmatter for revision and stance. Yours to keep, anytime.</p>
        <a className="obtn" href="/space/export" download>Download Markdown (.zip)</a>
      </section>
      <section className="doc danger"><div className="dh"><h2 className="serif">Delete your space</h2></div>
        <p className="mut">Permanently deletes your account, every document, all history, agents, keys and call logs. Connected agents lose access. This can&apos;t be undone; export first if you want a copy.</p>
        <form action={deleteAccount} className="inline">
          <input name="confirm" className="field" placeholder="Type: delete my space" autoComplete="off" />
          <button className="obtn bad">Delete everything</button>
        </form>
      </section>
    </div>
  );
}
