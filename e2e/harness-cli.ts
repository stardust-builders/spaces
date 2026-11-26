/** npm run e2e:harness — start the local harness (DB + next dev + fake WorkOS + MCP) and keep it up until Ctrl-C.
 *  Then run suites against it without restarting: E2E_TARGET=local E2E_REUSE_HARNESS=1 npx vitest run -c e2e/vitest.config.ts */
import { startHarness, stopHarness } from "./lib/harness.js";
await startHarness({ mcp: true, web: true });
console.log("[e2e harness] up: web http://localhost:3100 · MCP http://localhost:3300/mcp · DB 127.0.0.1:5433 · fake WorkOS :3199");
const stop = async () => { await stopHarness(); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
setInterval(() => {}, 1 << 30);
