import { redirect } from "next/navigation";
import { isConnectApp } from "../../../src/connect-apps";

/** Short, shareable address for the connect screen: spacesmem.com/connect (and /connect?app=grok to open one app's row).
 *  Signed-out visitors land on /join through /start. */
export default async function Connect({ searchParams }: { searchParams: Promise<{ app?: string }> }) {
  const { app } = await searchParams;
  redirect(`/start?step=5&from=agents${isConnectApp(app) ? `&app=${app}` : ""}`);
}
