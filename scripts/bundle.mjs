import { readFile, writeFile, readdir, mkdir, copyFile, access } from "node:fs/promises"
import { join } from "node:path"
import { execFileSync } from "node:child_process"
const { version } = JSON.parse(await readFile("package.json", "utf8"))
const config = JSON.parse(await readFile("src-tauri/tauri.conf.json", "utf8"))
const [os] = process.argv.slice(2)
const target = {
  windows: "x86_64-pc-windows-msvc",
  macos: "universal-apple-darwin",
  linux: "x86_64-unknown-linux-gnu",
}[os]
if (
  !target ||
  config.version !== version ||
  !(await readFile("src-tauri/Cargo.toml", "utf8")).includes(`version = "${version}"`)
)
  throw Error("Check version numbers and target OS")
const env = process.env
const stable = env.GITHUB_REF_TYPE === "tag"
const updaterKey = env.MORN_UPDATER_PUBLIC_KEY?.trim()
const appId =
  env.MORN_MICROSOFT_CLIENT_ID?.trim() ||
  (await readFile("src-tauri/microsoft-client-id.txt", "utf8")).trim()
if (stable) {
  if (env.GITHUB_REF_NAME !== "v" + version) throw Error("Tag must match all app versions")
  if (!updaterKey || !env.TAURI_SIGNING_PRIVATE_KEY || !env.MORN_UPDATER_URL)
    throw Error("Set both Tauri signing keys and the update URL")
  if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(appId))
    throw Error("Set the registered Microsoft public client ID")
}
if (!stable) {
  for (const name of [
    "MORN_UPDATER_PUBLIC_KEY",
    "MORN_UPDATER_URL",
    "TAURI_SIGNING_PRIVATE_KEY",
    "TAURI_SIGNING_PRIVATE_KEY_PASSWORD",
  ])
    delete env[name]
}
if (!env.MORN_DISCORD_ID) delete env.MORN_DISCORD_ID
if (!env.MORN_MICROSOFT_CLIENT_ID) delete env.MORN_MICROSOFT_CLIENT_ID
const bundle = {
  targets: { windows: ["nsis", "msi"], macos: ["app", "dmg"], linux: ["deb", "appimage"] }[os],
  createUpdaterArtifacts: stable,
}
const plugins = stable ? { updater: { pubkey: updaterKey, endpoints: [env.MORN_UPDATER_URL] } } : {}
await writeFile("release-config.json", JSON.stringify({ bundle, plugins }))
execFileSync(
  process.execPath,
  [
    "node_modules/@tauri-apps/cli/tauri.js",
    "build",
    "--target",
    target,
    "--config",
    "release-config.json",
    "--ci",
  ],
  { stdio: "inherit", env },
)
const base = join("src-tauri", "target", target, "release", "bundle")
const dest = "release-assets"
await mkdir(dest, { recursive: true })
const arch = os === "macos" ? "universal" : "x64"
const expected = {
  windows: [
    ["nsis", ".exe"],
    ["msi", ".msi"],
  ],
  macos: [["dmg", ".dmg"]],
  linux: [
    ["deb", ".deb"],
    ["appimage", ".AppImage"],
  ],
}[os]
if (stable && os === "macos") expected.push(["macos", ".app.tar.gz"])
for (const [dir, ext] of expected) {
  const files = (await readdir(join(base, dir))).filter((f) => f.endsWith(ext))
  if (files.length !== 1) throw Error(`Expected one ${ext} in ${dir}${JSON.stringify(files)}`)
  const from = join(base, dir, files[0])
  const to = join(dest, `Morn-${version}-${os}-${arch}${ext}`)
  await copyFile(from, to)
  if (stable && [".exe", ".AppImage", ".app.tar.gz"].includes(ext)) {
    await access(from + ".sig")
    await copyFile(from + ".sig", to + ".sig")
  }
}
