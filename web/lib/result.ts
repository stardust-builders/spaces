/** What a web server action returns to the client (shown as a toast). */
export type Result = { ok: boolean; message: string; token?: string; href?: string };
