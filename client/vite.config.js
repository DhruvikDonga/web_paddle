import { defineConfig } from "vite";
import wasm from "vite-plugin-wasm";
import basicSsl from "@vitejs/plugin-basic-ssl";
export default defineConfig({
  plugins: [
    wasm(),
    basicSsl(), // 2. Add it to the plugins list
  ],
  resolve: {
    alias: {
      "/pkg": "./pkg",
    },
  },
  build: {
    target: "esnext",
  },
  worker: {
    format: "es",
    plugins: () => [wasm()],
  },
  server: {
    https: true, // 3. Enable HTTPS
    host: "0.0.0.0",

    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
    },
    fs: {
      allow: ["..", "./pkg"],
    },
  },
});
