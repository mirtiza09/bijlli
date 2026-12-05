import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // No Next.js dev badge in the corner (keeps screen recordings clean).
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
  // Tesseract runs in a worker thread and loads its WebAssembly core and
  // language data from node_modules at runtime, so it is not bundled.
  serverExternalPackages: ["tesseract.js", "tesseract.js-core", "@tesseract.js-data/eng"],
  // Prompt files and OCR language data are read at runtime by the API routes; make sure they ship.
  outputFileTracingIncludes: {
    "/api/**": ["./prompts/**", "./node_modules/@tesseract.js-data/eng/4.0.0/**", "./node_modules/tesseract.js-core/**"],
  },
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
