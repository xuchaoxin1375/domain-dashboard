import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

function webBuildIdPlugin(): Plugin {
  let buildId = "";
  return {
    name: "domain-dashboard-web-build-id",
    apply: "build",
    buildStart() {
      buildId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    },
    transformIndexHtml() {
      if (!buildId) return [];
      return [
        {
          tag: "meta",
          attrs: { name: "web-build-id", content: buildId },
          injectTo: "head",
        },
      ];
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), webBuildIdPlugin()],
  resolve: {
    dedupe: ["react", "react-dom"],
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
