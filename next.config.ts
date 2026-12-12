import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Arena previews are proxied through a per-sandbox *.e2b.app origin.
  allowedDevOrigins: ["*.e2b.app"],
};

export default nextConfig;
