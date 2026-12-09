import { SETUP_PROMPT } from "@/lib/config";

// The setup prompt as plain text, for the Claude Code one-liner (`claude "$(curl -fsSL …/setup.txt)"`).
export const dynamic = "force-static";

export function GET() {
  return new Response(SETUP_PROMPT, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300" } });
}
