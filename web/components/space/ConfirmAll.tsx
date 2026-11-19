"use client";
import { confirmAllEntries } from "@/app/space/actions";
import { Icon } from "../ui/Icon";
import { formOf, useAction } from "../ui/client";

export function ConfirmAllButton({ ids, n, label }: { ids: string[]; n: number; label: string }) {
  const { run, pending } = useAction();
  return (
    <button type="button" className="btn btn-secondary btn-sm" disabled={pending} aria-busy={pending} aria-label={`Confirm all ${n} notes in ${label}`}
      onClick={() => run(confirmAllEntries, formOf({ ids: ids.join(",") }))}>
      {pending ? <span className="spin" aria-hidden="true" /> : <Icon name="check" size={15} strokeWidth={2.2} />}Confirm all {n}
    </button>
  );
}
