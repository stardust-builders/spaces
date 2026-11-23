// Product analytics events. Spaces has no analytics vendor yet, so each event is one structured log line
// (`{"type":"event",...}`) that Vercel's logs or a log drain can pick up. Swap `sink` to send them elsewhere.
export interface ProductEvent { event: string; account_id: string; at: string; [key: string]: unknown }

let sink: (e: ProductEvent) => void = (e) => console.info(JSON.stringify({ type: "event", ...e }));

export function track(event: string, accountId: string, props: Record<string, unknown> = {}) {
  try { sink({ event, account_id: accountId, at: new Date().toISOString(), ...props }); } catch { /* analytics must never break a request */ }
}

/** Tests only: capture events instead of logging them. Returns a function that restores the previous sink. */
export function captureEvents(into: ProductEvent[]) {
  const previous = sink;
  sink = (e) => { into.push(e); };
  return () => { sink = previous; };
}
