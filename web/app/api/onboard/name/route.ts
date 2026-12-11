import { NextResponse, type NextRequest } from "next/server";
import { authOrigin } from "@/lib/auth-origin";
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";
import { webPrincipal } from "@/lib/space";
import { answerNamePrompt, safeStartPath } from "../../../../../src/name-prompt";

export async function POST(req: NextRequest) {
  const origin = authOrigin(req);
  if (req.headers.get("origin") !== origin) return new Response(null, { status: 403 });
  const form = await req.formData().catch(() => null);
  if (!form) return new Response(null, { status: 400 });

  const next = safeStartPath(form.get("next"));
  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL(`/auth/login?next=${encodeURIComponent(next)}`, origin), 303);
  const principal = await webPrincipal(session.accountId);
  if (!principal) return NextResponse.redirect(new URL("/auth/logout", origin), 303);

  const name = form.get("name");
  await answerNamePrompt(db(), principal, form.has("skip") || typeof name !== "string" ? "" : name);
  return NextResponse.redirect(new URL(next, origin), 303);
}
