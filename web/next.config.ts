import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  // The onboarding writes reuse the MCP server's store code in ../src (same rules, same DB).
  experimental: { externalDir: true },
  outputFileTracingRoot: path.join(__dirname, ".."),
  serverExternalPackages: ["pg"],
  // spacesmem.com/spaces is the shareable entry: it opens onboarding (signed out, /start sends you to /join).
  // Security headers on every page. Vercel already sends HSTS. The CSP only sets directives that can't break pages
  // (no script-src: Next's inline bootstrap scripts would need nonces); it blocks framing (clickjacking) and <base> or
  // plugin injection.
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
      ],
    }];
  },
  async redirects() {
    return [{ source: "/spaces", destination: "/start", permanent: false }];
  },
  webpack(config) {
    config.resolve.extensionAlias = { ".js": [".ts", ".js"] };
    // Code in ../src looks for packages in the repo root, which isn't installed when Vercel builds web/ alone.
    config.resolve.modules = ["node_modules", ...(config.resolve.modules ?? []), path.join(__dirname, "node_modules")];
    return config;
  },
};
export default nextConfig;
