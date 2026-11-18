import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The onboarding writes reuse the MCP server's store code in ../src (same rules, same DB).
  experimental: { externalDir: true },
  outputFileTracingRoot: path.join(__dirname, ".."),
  serverExternalPackages: ["pg"],
  webpack(config) {
    config.resolve.extensionAlias = { ".js": [".ts", ".js"] };
    return config;
  },
};
export default nextConfig;
