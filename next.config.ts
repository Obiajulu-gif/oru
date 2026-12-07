import type { NextConfig } from "next";

const isolation = [
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
];

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite"],
  async headers() {
    return [
      { source: "/client/:path*", headers: isolation },
      { source: "/worker/:path*", headers: isolation },
      { source: "/dev/:path*", headers: isolation },
    ];
  },
};

export default nextConfig;
