import { NextResponse } from "next/server";
import { parseSetupUpdate, updateSetup } from "../../../../../src/onboarding";
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const update = parseSetupUpdate(await req.json().catch(() => null));
  if (!update) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const progress = await updateSetup(db(), session.accountId, update);
  return progress ? NextResponse.json(progress) : NextResponse.json({ error: "not_found" }, { status: 404 });
}
