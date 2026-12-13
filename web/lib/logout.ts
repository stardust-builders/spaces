/** Sign-out rules shared by the /auth/logout route and the /auth/signout confirm page. No Next imports (unit-tested). */

/** Where to go after signing out: only back to the invite pages (keeping a code), never an arbitrary URL. */
export function logoutTarget(next: string | null | undefined): string {
  return next === "/activate" || (next && /^\/join(\?code=[\w-]{1,64})?$/.test(next)) ? next : "/";
}

/** A sign-out POST must come from one of our own pages: browsers send Origin on every form POST, so a missing or
 *  foreign Origin is refused (stops another site from signing people out). */
export function sameOrigin(origin: string | null, allowed: (string | null | undefined)[]): boolean {
  return !!origin && origin !== "null" && allowed.some((a) => !!a && a === origin);
}

/** The confirm page for an old GET link, keeping a safe `next`. */
export function confirmHref(next: string | null | undefined): string {
  const to = logoutTarget(next);
  return to === "/" ? "/auth/signout" : `/auth/signout?next=${encodeURIComponent(to)}`;
}
