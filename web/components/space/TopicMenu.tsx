"use client";
import { topicStatus, deleteTopic, confirmDoc } from "@/app/space/actions";
import { Icon } from "../ui/Icon";
import { OverflowActions, formOf, useAction, type OverflowItem } from "../ui/client";

/** Topic "…" menu: status changes, then archive / delete behind a confirmation dialog. */
export function TopicMenu({ id, title, status }: { id: string; title: string; status: string }) {
  const st = (s: string, label: string, icon: string): OverflowItem => ({ label, icon, action: topicStatus, fields: { id, status: s } });
  const items: (OverflowItem | "sep")[] = [
    ...(status !== "active" ? [st("active", "Mark active", "refresh")] : []),
    ...(status !== "done" ? [st("done", "Mark done", "check")] : []),
    ...(status !== "paused" ? [st("paused", "Pause", "clock")] : []),
    "sep",
    ...(status !== "archived" ? [{ ...st("archived", "Archive topic", "archive"), confirm: { title: `Archive “${title}”?`, body: "It moves out of your topic list. Agents can still find it if you ask. You can unarchive it anytime.", confirmLabel: "Archive" } }] : []),
    { label: "Delete topic…", icon: "trash", danger: true, action: deleteTopic, fields: { id },
      confirm: { title: `Delete “${title}” permanently?`, body: "Its overview, notes, pages and all version history are deleted. This can't be undone. Export first if you want a copy.", confirmLabel: "Delete topic" } },
  ];
  return <OverflowActions items={items} label="Topic actions" />;
}

export function ConfirmDocButton({ id, rev }: { id: string; rev: number }) {
  const { run, pending } = useAction();
  return (
    <button type="button" className="btn btn-confirm btn-sm" disabled={pending} onClick={() => run(confirmDoc, formOf({ id, rev }))}>
      {pending ? <span className="spin" aria-hidden="true" /> : <Icon name="check" size={15} strokeWidth={2.2} />}Confirm
    </button>
  );
}
