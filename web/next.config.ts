import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The onboarding writes reuse the MCP server's store code in ../src (same rules, same DB).
  experimental: { externalDir: true },
  outputFileTracingRoot: path.join(__dirname, ".."),
  serverExternalPackages: ["pg"],
  // stardust.builders/spaces is the shareable entry: it opens onboarding (signed out, /start sends you to /join).
  async redirects() {
    return [{ source: "/spaces", destination: "/start", permanent: false }];
  },
  webpack(config) {
    config.resolve.extensionAlias = { ".js": [".ts", ".js"] };
    return config;
  },
};
export default nextConfig;
