import { mkdir, cp, writeFile, readFile } from "node:fs/promises"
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
const cfg = { repo: repo || "", contact }
const entries = {
  index: "Morn · Minecraft Java Edition launcher",
  "cape-studio": "Cape Studio · Morn",
  download: "Download Morn",
  changelog: "Changelog · Morn",
  support: "Support · Morn",
  terms: "Terms · Morn",
  privacy: "Privacy · Morn",
}
const template = await readFile("site/layout.html", "utf8")
const studio = await readFile("site/studio.html", "utf8")
const logo = (await readFile("site/morn.svg", "utf8"))
  .replace(/<rect[^>]+>/, "").replace('width="1024" height="1024"', 'aria-hidden="true"')
await mkdir("_site", { recursive: true })
for (const file of ["morn.svg", "Sora-LICENSE.txt", "sora.woff2", "site.js", "style.css", "studio.css", "studio.js"]) {
  await cp("site/" + file, "_site/" + file)
}
await writeFile("_site/blossom.webp", Buffer.from(await readFile("site/blossom.webp.b64","utf8"), "base64"))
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
      : "Morn is a free, open-source launcher for Minecraft Java Edition. Manage mods, run local servers and create your own cape.",
    extra: editor
      ? '<link rel="stylesheet" href="studio.css"><script defer src="studio.js"></script>'
      : '<link rel="preload" href="blossom.webp" as="image">',
    content: '<noscript>Enable JavaScript to use Morn’s website.</noscript>' + (editor ? studio : ""),
  }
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
