import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["imagescript"],
  transpilePackages: ["@mobel-unique/shared"],
};

export default nextConfig;
