import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Permet de lancer `next build` sans écraser le dossier du serveur de dev (NEXT_DIST_DIR=.next-build)
  distDir: process.env.NEXT_DIST_DIR || ".next",
  images: {
    remotePatterns: [{ protocol: "https", hostname: "*.supabase.co" }],
  },
};

export default nextConfig;
