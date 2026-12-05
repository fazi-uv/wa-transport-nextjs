import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* Static export: the app is a pure client-side SPA (single "use client"
     page, no API routes / server actions / SSR) talking to the Render
     backend from the browser. Cloudflare Pages serves the `out/` dir.
     (Evaluated @opennextjs/cloudflare 1.20.20 first: it supports Next 16
     but deploys to Workers only, not to this Pages project.) */
  output: "export",
  /* cacheComponents / partialPrefetching are off: Next 16 does not support
     them together with `output: "export"`. They are optional performance
     features; the app is a single client-side page, so nothing visible
     changes. */
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
