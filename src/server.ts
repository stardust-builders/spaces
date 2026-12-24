import { createServer } from "node:http";
import { getApp } from "./app.js";

/** Local Node server: adapts node:http to the web-standard handler. */
const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "127.0.0.1";
const { handle } = await getApp();

createServer(async (req, res) => {
  try {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v); else if (v) headers.set(k, v.join(", "));
    const body = chunks.length && req.method !== "GET" && req.method !== "HEAD" ? Buffer.concat(chunks) : undefined;
    const out = await handle(new Request(`http://${req.headers.host ?? "localhost"}${req.url}`, { method: req.method, headers, body }));
    res.writeHead(out.status, Object.fromEntries(out.headers));
    res.end(Buffer.from(await out.arrayBuffer()));
  } catch (e) {
    console.error("HTTP request failed");
    res.writeHead(500).end("internal error");
  }
}).listen(port, host, () => console.log(`Spaces MCP listening on ${host}:${port} (/mcp)`));
