import { entryAction } from "@/app/space/actions";
import type { LogEntry } from "../../src/manage";
import { Danger } from "./SpaceUi";

/** One row per `- date · stance · kind — text` entry, newest first, with confirm / edit / delete. */
export function Entries({ docId, rev, entries, back }: { docId: string; rev: number; entries: LogEntry[]; back: string }) {
  if (!entries.length) return null;
  return (
    <ul className="entries">
      {[...entries].reverse().map((e) => (
        <li key={e.index} className={e.stance}>
          <div className="em">
            <span className="date">{e.date}</span>
            <span className={`pill ${e.stance}`}>{e.stance}</span>
            <span className="kind">{e.kind}</span>
          </div>
          <div className="et">{e.text}</div>
          <div className="ea">
            {e.stance === "proposed" && (
              <form action={entryAction}>
                <Hidden docId={docId} rev={rev} line={e.line} back={back} action="confirm" />
                <button className="lnk ok">Confirm</button>
              </form>
            )}
            <details>
              <summary className="lnk">Edit</summary>
              <form action={entryAction} className="editrow">
                <Hidden docId={docId} rev={rev} line={e.line} back={back} action="edit" />
                <textarea name="text" className="field" defaultValue={e.text} rows={2} maxLength={2000} />
                <button className="obtn sm">Save &amp; confirm</button>
              </form>
            </details>
            <form action={entryAction}>
              <Hidden docId={docId} rev={rev} line={e.line} back={back} action="delete" />
              <Danger question="Delete this entry? Older versions stay in the history.">Delete</Danger>
            </form>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Hidden({ docId, rev, line, back, action }: { docId: string; rev: number; line: string; back: string; action: string }) {
  return (<>
    <input type="hidden" name="id" value={docId} />
    <input type="hidden" name="rev" value={rev} />
    <input type="hidden" name="line" value={line} />
    <input type="hidden" name="back" value={back} />
    <input type="hidden" name="action" value={action} />
  </>);
}
