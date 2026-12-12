import { createHash } from "node:crypto"
import { createReadStream } from "node:fs"
import { readdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
const { version } = JSON.parse(await readFile("package.json", "utf8"))
const repo = process.env.GITHUB_REPOSITORY
const stable = process.env.GITHUB_REF_TYPE === "tag"
const root = "release-assets"
const files = (await readdir(root)).sort()
const outputs = [
  "windows-x64.exe",
  "windows-x64.msi",
  "linux-x64.deb",
  "linux-x64.AppImage",
  "macos-universal.dmg",
]
const name = (suffix) => "Morn-" + version + "-" + suffix
for (const file of outputs) if (!files.includes(name(file))) throw Error("Missing " + file)
if (stable) {
  const platforms = {}
  for (const [key, suffix] of Object.entries({
    "windows-x86_64": "windows-x64.exe",
    "linux-x86_64": "linux-x64.AppImage",
    "darwin-x86_64": "macos-universal.app.tar.gz",
    "darwin-aarch64": "macos-universal.app.tar.gz",
  })) {
    const file = name(suffix)
    const signature = (await readFile(join(root, file + ".sig"), "utf8")).trim()
    if (!files.includes(file) || !signature) throw Error("Missing signed update " + file)
    platforms[key] = { signature, url: `https://github.com/${repo}/releases/download/v${version}/${file}` }
  }
  await writeFile(
    join(root, "latest.json"),
    JSON.stringify(
      { version, notes: "Morn " + version, pub_date: new Date().toISOString(), platforms },
      null,
      2,
    ),
  )
  files.push("latest.json")
}
let sums = ""
for (const file of files) {
  if (file === "SHA256SUMS.txt") continue
  const hash = createHash("sha256")
  for await (const block of createReadStream(join(root, file))) hash.update(block)
  sums += hash.digest("hex") + "  " + file + "\n"
}
await writeFile(join(root, "SHA256SUMS.txt"), sums)
