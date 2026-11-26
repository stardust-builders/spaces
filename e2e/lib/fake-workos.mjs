// E2E copy of scripts/fake-workos.mjs, plus: POST /next {email, firstName: null} signs the next user in with NO
// first/last name (WorkOS email sign-in without a profile name), for the profile-name regression test.
// Stand-in for WorkOS AuthKit so the local harness can run real sign-ins end to end.
//   node scripts/fake-workos.mjs            # listens on :3199
// Run next dev with WORKOS_API_URL=http://localhost:3199.
//   GET  /user_management/authorize?redirect_uri&state&...   → redirects back with code=<as>, or error=access_denied
//        The identity comes from ?as=<email> on the authorize URL, else from POST /next {email}.
//   POST /user_management/authenticate {code}                → { user } for that email
//   GET  /user_management/sessions/logout?session_id         → records it (see GET /logged-out)
//   POST /next {email, cancel?}                               → sets who the next sign-in is (tests)
import { createServer } from "node:http";

const PORT = Number(process.env.FAKE_WORKOS_PORT ?? 3199);
let next = { email: "fresh@example.com", cancel: false, firstName: undefined };
const seen = [];
const loggedOut = [];
const jwt = (claims) => ["{}", JSON.stringify(claims), "sig"].map((s, i) => i === 2 ? s : Buffer.from(s).toString("base64url")).join(".");

const body = (req) => new Promise((ok) => { let s = ""; req.on("data", (c) => (s += c)); req.on("end", () => ok(s ? JSON.parse(s) : {})); });
const idFor = (email) => "user_" + email.replace(/[^a-z0-9]/gi, "_");

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (req.method === "GET" && url.pathname === "/user_management/authorize") {
    const params = Object.fromEntries(url.searchParams);
    seen.push(params);
    const back = new URL(params.redirect_uri);
    back.searchParams.set("state", params.state);
    if (next.cancel) back.searchParams.set("error", "access_denied");
    else back.searchParams.set("code", encodeURIComponent(url.searchParams.get("as") ?? next.email));
    res.writeHead(302, { location: back.href }).end();
    return;
  }
  if (req.method === "POST" && url.pathname === "/user_management/authenticate") {
    const { code } = await body(req);
    const email = decodeURIComponent(code ?? "");
    if (!email.includes("@")) { res.writeHead(400).end("bad code"); return; }
    const [first] = email.split("@");
    const firstName = next.firstName === undefined ? first[0].toUpperCase() + first.slice(1) : next.firstName;
    res.writeHead(200, { "content-type": "application/json" })
      .end(JSON.stringify({ access_token: jwt({ sid: "session_" + idFor(email), sub: idFor(email) }), user: { id: idFor(email), email, email_verified: true, first_name: firstName, last_name: next.lastName ?? null } }));
    return;
  }
  if (req.method === "POST" && url.pathname === "/next") {
    next = { cancel: false, firstName: undefined, ...(await body(req)) };
    res.writeHead(204).end();
    return;
  }
  if (req.method === "GET" && url.pathname === "/user_management/sessions/logout") {
    loggedOut.push(url.searchParams.get("session_id"));
    res.writeHead(200).end();
    return;
  }
  if (req.method === "GET" && url.pathname === "/logged-out") {
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(loggedOut));
    return;
  }
  if (req.method === "GET" && url.pathname === "/seen") {
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(seen));
    return;
  }
  res.writeHead(404).end();
}).listen(PORT, () => console.log(`fake WorkOS on http://localhost:${PORT}`));
