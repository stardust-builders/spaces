export const DEFAULT_WEB_URL = "https://stardust.builders";
export const LEGACY_WEB_HOST = "spaces-web-nine.vercel.app";
export const DEFAULT_MCP_BASE_URL = "https://spaces.stardust.builders";
export const ALIAS_MCP_BASE_URL = "https://mcp.stardust.builders";
export const LEGACY_MCP_BASE_URL = "https://spaces-phi-nine.vercel.app";
export const DEFAULT_MCP_URL = `${DEFAULT_MCP_BASE_URL}/mcp`;

export function requestHost(req: Request) {
  return (req.headers.get("host") ?? new URL(req.url).host).toLowerCase();
}

export function canonicalWebUrl(configured?: string) {
  const url = configured?.replace(/\/+$/, "");
  return url && url !== `https://${LEGACY_WEB_HOST}` ? url : DEFAULT_WEB_URL;
}

/** Every production MCP origin; tokens issued for any of their /mcp resources are accepted. */
export const PRODUCTION_MCP_BASE_URLS = [DEFAULT_MCP_BASE_URL, ALIAS_MCP_BASE_URL, LEGACY_MCP_BASE_URL];
