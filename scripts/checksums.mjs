import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { createReadStream } from "node:fs"
import { readdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
const { version } = JSON.parse(await readFile("package.json", "utf8"))
const repo = process.env.GITHUB_REPOSITORY
const stable = process.env.GITHUB_REF_TYPE === "tag"
const partial = process.env.MORN_WINDOWS_LINUX_RECOVERY === "true"
if (partial && (stable || process.env.GITHUB_REF_NAME !== "main" || process.env.MORN_PUBLISH !== "true"))
  throw Error("Partial recovery is only permitted for signed previews from main")
const root = "release-assets"
const files = (await readdir(root)).sort()
const outputs = [
  "windows-x64.exe",
  "windows-x64.msi",
  "linux-x64.deb",
  "linux-x64.AppImage",
  ...(process.env.MORN_PRESENCE_ASSETS === "true"
    ? ["1.21.11", "26.1", "26.1.1", "26.1.2", "26.2", "26.3"].map(game => "presence-" + game + ".jar")
    : []),
  ...(!partial ? ["macos-universal.dmg", "macos-universal.app.tar.gz"] : []),
]
const name = (suffix) => "Morn-" + version + "-" + suffix
for (const file of outputs) if (!files.includes(name(file))) throw Error("Missing " + file)
if (files.length !== outputs.length) throw Error("Unexpected release assets")
if (process.env.MORN_PUBLISH === "true") {
  if (!process.env.MORN_UPDATE_SIGNING_KEY) throw Error("Missing update signing key")
  if (!repo || !/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(repo)) throw Error("Invalid repository")
  const sequence = partial ? process.env.MORN_RECOVERY_SEQUENCE : process.env.GITHUB_RUN_NUMBER
  const tag = stable ? "v" + version : "preview-" + version + "-" + sequence
  if (!stable && !/^\d+$/.test(sequence || "")) throw Error("Missing run number")
  if (stable && tag !== process.env.GITHUB_REF_NAME) throw Error("Mismatched release tag")
  const platforms = {}
  const targets = {
    "windows-x86_64-nsis": "windows-x64.exe",
    "windows-x86_64-msi": "windows-x64.msi",
    "linux-x86_64-appimage": "linux-x64.AppImage",
    "linux-x86_64-deb": "linux-x64.deb",
    ...(!partial ? {
      "darwin-x86_64": "macos-universal.app.tar.gz",
      "darwin-aarch64": "macos-universal.app.tar.gz",
    } : {}),
  }
  for (const suffix of new Set(Object.values(targets))) {
    const file = name(suffix)
    const path = join(root, file)
    execFileSync(process.execPath, [
      "node_modules/@tauri-apps/cli/tauri.js", "signer", "sign", "--app-version", version, path,
    ], {
      env: {
        ...process.env,
        TAURI_SIGNING_PRIVATE_KEY: process.env.MORN_UPDATE_SIGNING_KEY.trim(),
        TAURI_SIGNING_PRIVATE_KEY_PASSWORD: "",
      },
      stdio: ["ignore", "ignore", "inherit"],
    })
    const signature = (await readFile(path + ".sig", "utf8")).trim()
    const comment = Buffer.from(signature, "base64").toString("utf8").split("\n")[2]
    if (!comment?.split("\t").includes("version:" + version)) throw Error("Unsigned version for " + file)
    files.push(file + ".sig")
    for (const [target, artifact] of Object.entries(targets)) {
      if (artifact === suffix)
        platforms[target] = { signature, url: "https://github.com/" + repo + "/releases/download/" + tag + "/" + file }
    }
  }
  platforms["windows-x86_64"] = platforms["windows-x86_64-nsis"]
  platforms["linux-x86_64"] = platforms["linux-x86_64-appimage"]
  await writeFile(
    join(root, "latest.json"),
    JSON.stringify({ version, notes: "Morn " + version, pub_date: new Date().toISOString(), platforms }, null, 2),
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
