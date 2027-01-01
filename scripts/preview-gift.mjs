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
    <meta charset="utf-8">${head.join("")}
    <body>${card}<script>
      const box = document.querySelector("dialog")
      box.showModal()
      document.getAnimations().forEach(a => { a.pause(); a.currentTime = 1600 })
      const ok = getComputedStyle(box).position !== "static" &&
        getComputedStyle(document.querySelector(".gift-hero")).backgroundImage.includes("gradient") &&
        document.getAnimations().some(a => a.animationName === "present-coin") === ${!reduced}
      if (ok) document.body.dataset.preview = "ok"
    </script></body></html>`)
  const url = "http://127.0.0.1:4173/gift.html"
  const flags = ["--headless","--disable-gpu","--hide-scrollbars","--virtual-time-budget=3000",
    "--run-all-compositor-stages-before-draw",`--window-size=${width},${height}`]
  const dom = execFileSync("google-chrome", [...flags, "--dump-dom", url], {encoding:"utf8"})
  execFileSync("google-chrome", [...flags, `--screenshot=gift-${mode}.png`, url])
  if (!dom.includes('data-preview="ok"')) throw Error("Missing gift styles or motion setting")
}

// Render the live card separately from the original 2027 animation. Confirm
// the browser uses local artwork, personalises the text and honours reduced motion.
const design = {
  title: "For {player}", message: "Thanks for playing!", sender: "Morn", art: "gem",
  effect: "fireworks", motion: "pop", speed: "normal", border: "neon",
  font: "bold", background: "#004350", accent: "#52ffca",
}
const event = { ...balance, gift: { coins: 50, newYear: 0, cards: [{coins: 50, design}] } }
const live = renderToStaticMarkup(h("dialog", { className:"surface popup daily-reward gift-receipt" },
  h("div", {className:"inside"},
    h("button", {className:"dismiss tool"}, h(X, {size:16})),
    h(RewardSummary, {name:"Alex",balance:event}),
    h("button", {className:"primary"}, "View in Locker"),
    h("button", {className:"soft"}, "Got it"))))
for(const [mode,width,height] of [["dark",520,740],["light",390,610]]) {
  await writeFile("dist/event.html", `<!doctype html><html data-mode="${mode}" data-reduced="${mode==="light"}">
    <meta charset="utf-8">${head.join("")}<body>${live}<script>
      const dialog = document.querySelector('dialog')
      dialog.showModal()
      const card = dialog.querySelector('.event-card')
      const active = document.getAnimations().some(a => a.animationName === 'event-pop')
      document.getAnimations().forEach(a => {a.pause(); a.currentTime = 1450})
      if (active === ${mode==="dark"} && card.querySelector('h2').textContent === "For Alex" &&
          card.querySelector('svg.card-art').getBoundingClientRect().height > 50 &&
          getComputedStyle(card).backgroundImage.includes("gradient") &&
          dialog.scrollWidth <= dialog.clientWidth + 1) document.body.dataset.preview = "ok"
    </script></body></html>`)
  const flags = ["--headless","--disable-gpu","--hide-scrollbars","--virtual-time-budget=3000",
    "--run-all-compositor-stages-before-draw",`--window-size=${width},${height}`]
  const url = "http://127.0.0.1:4173/event.html"
  const dom = execFileSync("google-chrome", [...flags, "--dump-dom", url], {encoding:"utf8"})
  execFileSync("google-chrome", [...flags, `--screenshot=gift-event-${mode}.png`, url])
  if (!dom.includes('data-preview="ok"')) throw Error("Check event layout and motion")
}
