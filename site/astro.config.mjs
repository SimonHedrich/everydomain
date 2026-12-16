// @ts-check
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://everydomain.space",
  trailingSlash: "always",
  integrations: [react(), sitemap()],
  build: { format: "directory" },
  vite: {
    // The dataset lives outside the site (../data/out), shared with the pipeline.
    server: { fs: { allow: [".."] } },
  },
});
