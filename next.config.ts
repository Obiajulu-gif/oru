import type { NextConfig } from "next";

const isolation = [
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
];

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite"],
  // Dev only: lets a second local origin (127.0.0.1) load dev assets, so client and worker can be tested side by side with separate cookies.
  allowedDevOrigins: ["127.0.0.1"],
  async headers() {
    return [
      { source: "/client/:path*", headers: isolation },
      { source: "/worker/:path*", headers: isolation },
      { source: "/dev/:path*", headers: isolation },
    ];
  },
};

export default nextConfig;
