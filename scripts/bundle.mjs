import { readFile, writeFile, readdir, mkdir, copyFile } from "node:fs/promises"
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
const updaterKey = (await readFile("src-tauri/update-public-key.txt", "utf8")).trim()
if (!updaterKey || !env.MORN_REPOSITORY) throw Error("Missing update key or GitHub repository")
env.MORN_UPDATE_CHANNEL = stable ? "stable" : "preview"
const override = env.MORN_MICROSOFT_CLIENT_ID?.trim()
const appId =
  (override === "YOUR_CLIENT_ID" ? "" : override) ||
  (await readFile("src-tauri/microsoft-client-id.txt", "utf8")).trim()
if (stable || env.MORN_PUBLISH === "true") {
  if (stable && env.GITHUB_REF_NAME !== "v" + version) throw Error("Tag must match all app versions")
  if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(appId) || /^(0{32}|f{32})$/i.test(appId.replaceAll("-", "")))
    throw Error("Set the registered Microsoft public client ID")
}
if (!env.MORN_DISCORD_ID) delete env.MORN_DISCORD_ID
if (appId) env.MORN_MICROSOFT_CLIENT_ID = appId
const bundle = {
  targets: { windows: ["nsis", "msi"], macos: ["app", "dmg"], linux: ["deb", "appimage"] }[os],
  // Signing runs in the publish job, after the platform builds finish.
  createUpdaterArtifacts: false,
}
if (os === "windows" && env.MORN_CERT_THUMBPRINT) {
  if (!/^[A-F0-9]{40}$/i.test(env.MORN_CERT_THUMBPRINT)) throw Error("Invalid certificate thumbprint")
  bundle.windows = {
    ...config.bundle.windows,
    certificateThumbprint: env.MORN_CERT_THUMBPRINT,
    digestAlgorithm: "sha256",
    timestampUrl: "http://timestamp.digicert.com",
  }
}
const plugins = {
  updater: {
    pubkey: updaterKey,
    requireSignedVersion: true,
    windows: { installMode: "passive" },
  },
}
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
if (os === "macos") {
  const folder = join(base, "macos")
  const apps = (await readdir(folder)).filter((f) => f.endsWith(".app"))
  if (apps.length !== 1) throw Error("Expected a single universal app")
  execFileSync("tar", ["-czf", join(dest, "Morn-" + version + "-macos-universal.app.tar.gz"), "-C", folder, apps[0]], {
    env: { ...env, COPYFILE_DISABLE: "1" },
  })
}
for (const [dir, ext] of expected) {
  const files = (await readdir(join(base, dir))).filter((f) => f.endsWith(ext))
  if (files.length !== 1) throw Error(`Expected one ${ext} in ${dir}${JSON.stringify(files)}`)
  const from = join(base, dir, files[0])
  const to = join(dest, `Morn-${version}-${os}-${arch}${ext}`)
  await copyFile(from, to)
}
