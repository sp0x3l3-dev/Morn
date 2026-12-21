import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

export default defineConfig({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  server: {
    host: "127.0.0.1",
    port: 1420,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  build: {
    target: ["chrome111", "safari16.4"],
    rollupOptions: {
      output: {
        manualChunks(id) {
          return id.includes("/node_modules/three/build/") ? "three" : undefined
        },
      },
    },
  },
})
