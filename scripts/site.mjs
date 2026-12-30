import { build } from "esbuild"
import { tmpdir } from "node:os"
import { resolve } from "node:path"
import { mkdir, cp, writeFile, readFile, mkdtemp, rm } from "node:fs/promises"
import { createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
let repo = process.env.GITHUB_REPOSITORY
if (!repo) {
  try {
    repo = execFileSync("git", ["remote", "get-url", "origin"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    })
      .trim()
      .match(/github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?$/)?.[1]
  } catch {}
}
if (repo && !/^[a-z\d_.-]+\/[a-z\d_.-]+$/i.test(repo)) throw Error("Invalid GitHub repository")
const contact = process.env.MORN_CONTACT || ""
if (contact && !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]+$/i.test(contact))
  throw Error("Check the public contact address")
// Refer to the same vanilla images as the launcher. Keep game files on the
// Minecraft asset server, outside the Pages artifact.
const manifest = await readFile("src-tauri/src/engine/artwork.rs","utf8")
const hashes = [...manifest.matchAll(/\("([a-f0-9]{40})", \d+\)/g)].map(m=>m[1])
function minecraft(hash) {
  if(!hash)throw Error("Missing Minecraft artwork in launcher manifest")
  return "https://resources.download.minecraft.net/" + hash.slice(0,2) + "/" + hash
}
const art = {
  sunset:minecraft(hashes[3]), grove:minecraft(hashes[1]), village:minecraft(hashes[7]),
  valley:minecraft(hashes[10]), grass:minecraft(hashes[14])
}
const donation = process.env.MORN_DONATION_URL || ""
let donationUrl = ""
if (donation) {
  const url = new URL(donation)
  if (url.protocol !== "https:" || url.username || url.password)
    throw Error("MORN_DONATION_URL must be a public HTTPS donation link")
  donationUrl = url.href
}
const cfg = { repo: repo || "", contact, art, donationUrl }
const entries = {
  index: "Morn · Minecraft Java Edition launcher",
  "cape-studio": "Cape Studio · Morn",
  download: "Download Morn",
  changelog: "Changelog · Morn",
  support: "Support · Morn",
  donate: "Support Morn · Donate",
  terms: "Terms · Morn",
  privacy: "Privacy · Morn",
}
const template = await readFile("site/layout.html", "utf8")
const studio = await readFile("site/studio.html", "utf8")
const logo = (await readFile("branding/morn.svg", "utf8"))
  .replace(/<rect[^>]+>/, "").replace('width="1024" height="1024"', 'aria-hidden="true"')
await mkdir("_site", { recursive: true })
for (const file of ["Sora-LICENSE.txt", "sora.woff2", "site.js", "style.css", "studio.css", "studio.js"]) {
  await cp("site/" + file, "_site/" + file)
}
await cp("branding/morn.svg","_site/morn.svg")
await cp("site/community","_site/community",{recursive:true})
await rm("_site/blossom.webp",{force:true})
// Use the Companion build's source in a temporary working directory. This also
// works on a clean checkout where the ignored companion/art folder is absent.
const temp = await mkdtemp(resolve(tmpdir(),"morn-site-"))
try {
  execFileSync("java",["-Djava.awt.headless=true",resolve("scripts/LockerArt.java")],{cwd:temp})
  const locker = JSON.parse(await readFile("companion/locker.json","utf8"))
  cfg.cloaks = locker.slice(0,5).map(item=>item.name)
  await mkdir("_site/companion/art",{recursive:true})
  for (const id of cfg.cloaks.keys()) {
    const name = "companion/art/cloth"+id+".png"
    await cp(resolve(temp,name),"_site/"+name)
  }
} finally { await rm(temp,{recursive:true,force:true}) }

// Keep the bundle two directories deep so locker.ts can resolve its own
// ../../companion/art URLs even when Pages is hosted under /Morn.
const notices = await Promise.all(["three","skinview3d","skinview-utils"].map(
  async name=>name+"\n"+await readFile("node_modules/"+name+"/LICENSE","utf8")))
const {outputFiles:[player]}=await build({
  entryPoints:["site/player.ts"],bundle:true,write:false,minify:true,
  format:"esm",target:"es2022",banner:{js:"/*! "+notices.join("\n")+" */"}
})
const revision = createHash("sha256").update(player.contents).digest("hex").slice(0,12)
cfg.player = "./assets/locker/player-"+revision+".js"
await mkdir("_site/assets/locker",{recursive:true})
await writeFile("_site/"+cfg.player,player.contents)
await writeFile("_site/context.js", "window.MORN=" + JSON.stringify(cfg) + "\n")
// Changing cached site.js must not replace a new editor with the old download page.
const revisions = new Map()
for (const file of ["style.css","site.js","context.js","studio.css","studio.js"]) {
  const hash = createHash("sha256").update(await readFile("_site/"+file)).digest("hex")
  revisions.set(file, hash.slice(0,12))
}
for (const [page,title] of Object.entries(entries)) {
  const editor = page === "cape-studio"
  const vars = {
    title, page, logo,
    here: page === "index" ? "./" : page,
    description: editor
      ? "Draw, import and preview a custom cape for Morn Companion on Fabric 26.3. Export a resource pack right in your browser."
      : page === "donate" ? "Help support Morn’s independent open-source development. Donations are completely optional."
      : "Morn is a free, open-source launcher for Minecraft Java Edition. Manage mods, run local servers and create your own cape.",
    extra: editor
      ? '<link rel="stylesheet" href="studio.css"><script defer src="studio.js"></script>'
      : '<link rel="preload" referrerpolicy="no-referrer" href="'+(page==="index"?art.sunset:art.grove)+'" as="image">',
    content: '<noscript>Enable JavaScript to use Morn’s website.</noscript>' + (editor ? studio : ""),
  }
  vars.extra = '<meta name="referrer" content="no-referrer">' + vars.extra
  const html = template.replace(/{{([a-z]+)}}/g, (_,key) => vars[key])
    .replace(/(href|src)="([a-z]+\.(?:css|js))"/g, (match,attr,file) =>
      revisions.has(file) ? attr+'="'+file+"?v="+revisions.get(file)+'"' : match)
    .replace('data-nav="' + page + '"', 'data-nav="' + page + '" aria-current="page"')
  await writeFile(`_site/${page}.html`,html)
  if (page !== "index") {
    await mkdir(`_site/${page}`,{ recursive: true })
    await writeFile(`_site/${page}/index.html`,html.replace("<head>",'<head><base href="../">'))
  }
}
const { version } = JSON.parse(await readFile("package.json", "utf8"))
console.log(`Morn ${version} website built for ${repo || "local preview"}.`)
