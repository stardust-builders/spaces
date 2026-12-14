"use client";

import { disconnectApp } from "@/app/space/agents/actions";
import { ConfirmAction } from "../ui/client";

export function DisconnectApp({ app, name, agent, usesKey }: { app: string; name: string; agent?: string; usesKey?: boolean }) {
  const label = agent ? "Disconnect" : "Disconnect all";
  return <ConfirmAction action={disconnectApp} fields={{ app, ...(agent ? { agent } : {}) }} trigger={label}
    triggerClass="btn btn-secondary apps-disconnect" confirmLabel={label}
    title={agent ? `Disconnect ${name}?` : `Disconnect all of ${name}?`}
    body={`${agent ? "This connection" : "All connections shown for this app"} will lose access to Spaces. Your saved notes stay.${usesKey ? " Any access keys used by these connections will be revoked." : ""}`} />;
}
