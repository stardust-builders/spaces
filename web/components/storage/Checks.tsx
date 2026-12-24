import { Icon } from "@/components/ui/Icon";
import type { Check } from "./copy";

/** Readable connection checks: what passed, what didn't, and the one thing to fix. */
export function Checks({ checks, label = "Connection checks" }: { checks: Check[]; label?: string }) {
  const hint = checks.find((c) => c.hint)?.hint;
  return <div className="zdr-checks-wrap">
    <ul className={`zdr-checks${hint ? " has-bad" : ""}`} aria-label={label}>
      {checks.map((c) => <li key={c.label} className={`is-${c.state}`}>
        <span className="zdr-check-ic" aria-hidden="true">
          {c.state === "ok" ? <Icon name="check" size={14} strokeWidth={2.2} /> : c.state === "bad" ? <Icon name="x" size={13} strokeWidth={2.2} /> : <i />}
        </span>
        <span className="grow">{c.label}<span className="sr">: {c.detail}</span></span>
        {c.detail && <small aria-hidden="true">{c.detail}</small>}
      </li>)}
    </ul>
    {hint && <p className="zdr-checks-hint" role="alert"><Icon name="info" size={16} />{hint}</p>}
  </div>;
}
