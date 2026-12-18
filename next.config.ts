import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  outputFileTracingIncludes: {
    "/api/ai/forecast": [
      "./ai-service/config/replenishment_policy.json",
      "./ai-service/artifacts/latest_replenishment_output.json",
    ],
    "/api/ai/suppliers": ["./ai-service/config/replenishment_policy.json"],
    "/api/forecast/stock": ["./ai-service/config/replenishment_policy.json"],
    "/api/alerts": ["./ai-service/config/replenishment_policy.json"],
    "/api/ai/chat": ["./ai-service/config/replenishment_policy.json"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: "/api/:path*",
      },
    ];
  },
};

export default nextConfig;
