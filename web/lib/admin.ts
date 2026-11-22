import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { adminEmails } from "../../src/invites";
import { db } from "./db";
import { getSession } from "./session";

export const requireAdmin = cache(async (next = "/admin") => {
  const session = await getSession();
  if (!session) redirect("/auth/login?next=" + next);
  const email = session.email?.toLowerCase();
  if (!email || session.emailVerified === false || !adminEmails().includes(email)) notFound();
  const [admin] = await db().query<{ id: string }>("select id from accounts where id=$1 and lower(email)=$2", [session.accountId, email]);
  if (!admin) notFound();
  return session;
});

export interface WaitlistEntry {
  sub: string;
  email: string | null;
  source: string;
  client_name: string | null;
  first_seen: Date;
}

export const listWaiting = (limit?: number) => db().query<WaitlistEntry>(
  "select sub, email, source, client_name, first_seen from waitlist where dismissed_at is null order by first_seen desc limit $1",
  [limit ?? null]);
