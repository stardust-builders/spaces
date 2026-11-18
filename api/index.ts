import { getApp } from "../src/app.js";

// Vercel Function (web-standard handler). vercel.json rewrites /mcp, /export, /health here.
const handler = async (req: Request) => (await getApp()).handle(req);
export const GET = handler;
export const POST = handler;
export const DELETE = handler;
