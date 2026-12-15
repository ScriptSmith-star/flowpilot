import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    const marketLens = process.env.MARKETLENS_URL ?? "http://127.0.0.1:8051";
    const northstar = process.env.NORTHSTAR_URL ?? "http://127.0.0.1:8052";
    return [
      { source: "/demo/marketlens", destination: `${marketLens}/` },
      { source: "/demo/marketlens/:path*", destination: `${marketLens}/:path*` },
      { source: "/demo/northstar", destination: `${northstar}/` },
      { source: "/demo/northstar/:path*", destination: `${northstar}/:path*` },
    ];
  },
};

export default nextConfig;
