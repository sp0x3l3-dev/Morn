// Use production styles and component markup for PR review without a real account.
import { build } from "esbuild"
import { readFile, writeFile } from "node:fs/promises"
import { execFileSync } from "node:child_process"
import { renderToStaticMarkup } from "react-dom/server"
import { createElement as h } from "react"
import { X } from "lucide-react"

await build({
  entryPoints: ["src/components/DailyRewardCard.tsx"],
  outfile: "dist/gift-card.mjs", bundle: true, packages: "external",
  platform: "node", format: "esm", jsx: "automatic",
})
const { RewardSummary } = await import("../dist/gift-card.mjs")
const balance = { points:60, daily:10, cost:300, credited:true, owned:false, gift:{ coins:50, newYear:50 } }
const card = renderToStaticMarkup(h("dialog", { className:"surface popup daily-reward gift-receipt" },
  h("div", {className:"inside"},
    h("button", {className:"dismiss tool"}, h(X, {size:16})),
    h(RewardSummary, {name:"Player",balance}),
    h("button", {className:"primary"}, "View in Locker"),
    h("button", {className:"soft"}, "Got it"))))
const head = (await readFile("dist/index.html","utf8")).match(/<link[^>]*rel="stylesheet"[^>]*>/g)
if (!head) throw Error("Missing production stylesheet")
for (const [mode,width,height] of [["dark",500,680],["light",500,540]]) {
  const reduced = mode === "light"
  await writeFile("dist/gift.html", `<!doctype html><html data-mode="${mode}" data-reduced="${reduced}">
    <meta charset="utf-8">${head.join("").replaceAll('href="/','href="./')}
    <body>${card}<script>document.querySelector("dialog").showModal()</script></body></html>`)
  execFileSync("google-chrome", ["--headless","--disable-gpu","--no-sandbox","--hide-scrollbars",
    "--virtual-time-budget=3000","--run-all-compositor-stages-before-draw",
    `--window-size=${width},${height}`,`--screenshot=gift-${mode}.png`, "file://" + process.cwd() + "/dist/gift.html"])
}
