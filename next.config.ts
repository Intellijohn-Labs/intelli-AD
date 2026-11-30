import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  experimental: {
    // Only the modules actually used are pulled in from these barrel packages (smaller initial JS).
    optimizePackageImports: ["lucide-react", "framer-motion", "zod", "react-hook-form", "@hookform/resolvers"],
    // Soft navigations reuse a page's data for a while, so going back to a section you just visited is instant. (Sign-out is a hard navigation, which drops this cache.)
    staleTimes: { dynamic: 30, static: 180 },
  },
};

export default nextConfig;
