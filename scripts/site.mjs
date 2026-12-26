import { mkdir, cp, writeFile, readFile } from "node:fs/promises"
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
const entries = ["index", "download", "changelog", "privacy", "terms", "support"]
const template = await readFile("site/layout.html", "utf8")
await mkdir("_site", { recursive: true })
await cp("site", "_site", { recursive: true, filter: (file) => !file.endsWith("layout.html") })
await cp("src/art/valley.svg", "_site/valley.svg")
await writeFile("_site/context.js", "window.MORN=" + JSON.stringify(cfg) + "\n")
for (const page of entries) {
  const title =
    page === "index"
      ? "Morn · Minecraft Java Edition launcher"
      : page.charAt(0).toUpperCase() + page.slice(1) + " · Morn"
  await writeFile(
    `_site/${page}.html`,
    template.replace("Morn · Launcher", title).replace('data-page="index"', `data-page="${page}"`),
  )
}
await mkdir("_site/download", { recursive: true })
const download = await readFile("_site/download.html","utf8")
await writeFile("_site/download/index.html",download.replace("<head>",'<head><base href="../">'))
const { version } = JSON.parse(await readFile("package.json", "utf8"))
console.log(`Morn ${version} website built for ${repo || "local preview"}.`)
