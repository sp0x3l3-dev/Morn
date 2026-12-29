import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { unzipSync } from "fflate"
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

// Use the exact badge and cloth sheets worn in game. Only materialize
// explicitly named PNGs, never arbitrary paths from a ZIP entry.
const companion = ["companion", "companion-part2", "companion-part3", "companion-part4"].map(name =>
  readFileSync(new URL("./src-tauri/" + name + ".b64", import.meta.url), "utf8")).join("")
const entries = unzipSync(Buffer.from(companion, "base64"))
const artwork = new URL("./companion/art/", import.meta.url)
mkdirSync(artwork, {recursive:true})
for(const stem of ["badge", ...Array.from({length:17}, (_,i)=>"cloth"+i)]) {
  const png=entries["assets/morn/textures/"+stem+".png"]
  if(!png)throw new Error("Missing companion texture "+stem)
  writeFileSync(new URL(stem+".png",artwork),png)
}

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
