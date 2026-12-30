/// <reference types="vitest/config" />
import { resolve } from "node:path"
import vue from "@vitejs/plugin-vue"
import AutoImport from "unplugin-auto-import/vite"
import { ElementPlusResolver } from "unplugin-vue-components/resolvers"
import Components from "unplugin-vue-components/vite"
import { defineConfig, loadEnv } from "vite"

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "")
  const micro = mode === "micro"
  const qiankun = mode === "qiankun"
  return {
    base: env.VITE_PUBLIC_PATH || "/",
    publicDir: qiankun ? resolve(__dirname, "deploy/qiankun") : undefined,
    resolve: { alias: { "@": resolve(__dirname, "src") } },
    server: { host: true, port: 3333, proxy: env.VITE_CLIENT_PROXY_TARGET ? { "/api/v1/knowledge": { target: env.VITE_CLIENT_PROXY_TARGET, changeOrigin: true } } : undefined },
    plugins: [
      vue(),
      AutoImport({
        imports: ["vue", "vue-router"],
        dts: "types/auto/auto-imports.d.ts",
        resolvers: [ElementPlusResolver({ importStyle: false })]
      }),
      Components({
        dts: "types/auto/components.d.ts",
        resolvers: [ElementPlusResolver({ importStyle: false })]
      })
    ],
    build: micro || qiankun
      ? {
          outDir: qiankun ? "dist-qiankun" : "dist-micro",
          cssCodeSplit: false,
          rollupOptions: {
            input: resolve(__dirname, qiankun ? "src/qiankun.ts" : "src/micro.ts"),
            preserveEntrySignatures: "strict",
            output: {
              format: qiankun ? "iife" : "system",
              inlineDynamicImports: true,
              entryFileNames: qiankun ? "knowledge-base.qiankun.js" : "knowledge-base.system.js",
              assetFileNames: asset => asset.names.some(name => name.endsWith(".css")) ? "knowledge-base.css" : "assets/[name]-[hash][extname]"
            }
          }
        }
      : undefined,
    test: { include: ["tests/**/*.test.{ts,js}"], environment: "happy-dom", server: { deps: { inline: ["element-plus"] } } }
  }
})
