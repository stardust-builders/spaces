export const DEFAULT_WEB_URL = "https://spacesmem.com";
export const LEGACY_WEB_HOST = "spaces-web-nine.vercel.app";
export const DEFAULT_MCP_BASE_URL = "https://mcp.spacesmem.com";
export const LEGACY_SPACES_MCP_BASE_URL = "https://spaces.stardust.builders";
export const ALIAS_MCP_BASE_URL = "https://mcp.stardust.builders";
export const LEGACY_MCP_BASE_URL = "https://spaces-phi-nine.vercel.app";
export const DEFAULT_MCP_URL = `${DEFAULT_MCP_BASE_URL}/mcp`;

export function requestHost(req: Request) {
  return (req.headers.get("host") ?? new URL(req.url).host).toLowerCase();
}

export function canonicalWebUrl(configured?: string) {
  const url = configured?.replace(/\/+$/, "");
  if (!url) return DEFAULT_WEB_URL;
  // The legacy Vercel host and the old stardust.builders domain both fall back to the canonical web URL.
  const host = URL.canParse(url) ? new URL(url).hostname : "";
  const retired = host === LEGACY_WEB_HOST || host === "stardust.builders" || host.endsWith(".stardust.builders");
  return retired ? DEFAULT_WEB_URL : url;
}

/** Every production MCP origin; tokens issued for any of their /mcp resources are accepted. */
export const PRODUCTION_MCP_BASE_URLS = [DEFAULT_MCP_BASE_URL, LEGACY_SPACES_MCP_BASE_URL, ALIAS_MCP_BASE_URL, LEGACY_MCP_BASE_URL];
