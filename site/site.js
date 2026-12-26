"use strict"
const { repo, contact } = window.MORN
const git = repo ? "https://github.com/" + repo : ""
const main = document.querySelector("main")
const page = document.body.dataset.page
const disclaimer =
  "Not an official Minecraft product, not approved by or associated with Mojang or Microsoft."
const features = [
  [
    "M3 7L12 2L21 7L12 12ZM3 12L12 17L21 12M3 17L12 22L21 17",
    "Separate instances",
    "Give each game its own mods, settings and worlds. Switch between Vanilla, Fabric, Quilt, Forge and NeoForge.",
  ],
  [
    "M10 18a8 8 0 1 1 0-16a8 8 0 1 1 0 16M16 16L22 22",
    "Discover on Modrinth",
    "Install a modpack in its own instance, find compatible releases and roll back mod updates.",
  ],
  [
    "M4 4H20V20H4ZM8 9H9V11H8ZM15 9H16V11H15ZM9 16H15",
    "Skins and cosmetics",
    "Try on a skin in 3D. On Fabric 26.3, open the in-game locker to paint a cape and pick a pet.",
  ],
  [
    "M5 6A9 9 0 1 1 3 14M5 2V7H10M12 7V12L16 14",
    "World backups",
    "Back up automatically after a clean exit. Restore a world or a whole instance from a local copy.",
  ],
  [
    "M4 3H20V21H4ZM8 8L11 11L8 14M13 15H17",
    "Local servers",
    "Run a Vanilla, Fabric or Paper server on this PC. Watch the console, install add-ons and back up the world.",
  ],
  [
    "M12 3V16M7 11L12 16L17 11M4 16V21H20V16",
    "Verified downloads",
    "Morn checks file hashes and selects Java for the game version you choose.",
  ],
]
function node(tag, text, parent, cls) {
  const el = document.createElement(tag)
  if (cls) el.className = cls
  if (text !== null) el.textContent = text
  parent.appendChild(el)
  return el
}
function link(parent, text, url, cls) {
  const a = node("a", text, parent, cls)
  a.href = url
  return a
}
function section(title, html) {
  main.innerHTML = `<section class="text"><h1>${title}</h1>${html}</section>`
  return main.firstElementChild
}
function home() {
  main.innerHTML = `<section class="hero">
    <div><div class="intro">Minecraft Java Edition</div><h1>Your worlds.<br><em>Your Morn.</em></h1>
    <p>An independent, open-source launcher for Minecraft: Java Edition. Keep a survival world, a competitive setup and a modded experiment side by side.</p>
    <div class="controls"><a class="button primary" href="download.html">Download Morn ↓</a><a class="button repo">View source</a></div></div>
    <a class="screen" href="home.svg"><img src="home.svg" width="943" height="890" alt="Morn Home with quick launch, instance shortcuts and popular modpacks"></a>
    </section>
    <section id="features"><h2>From first install to last save.</h2><div class="grid">${features.map(([path, title, copy]) => `<article><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg><h3>${title}</h3><p>${copy}</p></article>`).join("")}</div></section>
    <section><h2>Inside the launcher</h2><div class="shots">
      <a href="instances.svg"><img loading="lazy" src="instances.svg" alt="Morn instance library"></a>
      <a href="settings.svg"><img loading="lazy" src="settings.svg" alt="Morn display settings with Dark, Light and Eye comfort"></a>
    </div></section>
    <section><h2>Questions</h2>
    <details><summary>Do I need to own Minecraft?</summary><p>Yes. Use a Microsoft account with verified Java Edition access. Morn does not include Minecraft, offer cracked accounts or bypass ownership checks.</p></details>
    <details><summary>Where are my worlds?</summary><p>Open Instances, select a game and click the folder icon. Saves live in that instance’s saves folder. Keep a separate copy before changing Minecraft versions.</p></details>
    <details><summary>Can I import a modpack?</summary><p>Use Instances → Import for supported Modrinth packs, CurseForge ZIPs and Prism folders. CurseForge downloads require a local API key. Install only files you trust.</p></details>
    <details><summary>What does it cost?</summary><p>Morn is free. Minecraft ownership, paid servers and other third-party services are separate.</p></details>
    <details><summary>Who makes Morn?</summary><p>Morn is an independent project. ${disclaimer}</p></details>
    </section>`
}
function numberOf(r) {
  return r.tag_name.match(/\d+\.\d+\.\d+(?:-\d+)?/)?.[0] ?? "0"
}
function drawDownloads(root, release) {
  const ua = navigator.userAgent
  const current = /Android|iPhone|iPad/.test(ua) ? "" : /Windows/.test(ua) ? "windows" :
    /Macintosh/.test(ua) ? "macos" : /Linux/.test(ua) ? "linux" : ""
  const platforms = [
    ["windows","Windows","64-bit · x64","exe","msi",
      "M2 4L11 2.8V11H2ZM13 2.6L23 1V11H13ZM2 13H11V21.2L2 20ZM13 13H23V23L13 21.4Z"],
    ["macos","macOS","Apple silicon and Intel","dmg",null,
      "M15 4C16 3 16.4 1.7 16.4 .5C14 1 12.2 2.6 12 5C13.2 5 14.2 4.8 15 4ZM20.5 8C18 4.2 14.7 6 12.1 6.7C7.3 4 2 7.5 3 14C3.6 18 6.8 23 9 23C11.4 23 12.6 21.1 15.5 22.7C18.7 24 21 18.5 21.8 16C17.5 14.3 17 10.3 20.5 8Z"],
    ["linux","Linux","64-bit · x64","AppImage","deb",
      "M4 2H20Q23 2 23 5V19Q23 22 20 22H4Q1 22 1 19V5Q1 2 4 2ZM5 8L9 12L5 16L6.4 17.4L12 12L6.4 6.6ZM12 16V18H19V16Z"],
  ]
  const label = node("div", null, root, "build-label")
  node("span",release.prerelease ? "Preview" : "Release",label)
  link(label,"v"+numberOf(release).split("-")[0],release.html_url)
  const grid=node("div",null,root,"platforms")
  for(const [id,title,arch,ext,alt,path] of platforms){
    const file = suffix => release.assets.find(a => a.name.endsWith("-"+id+"-"+(id==="macos"?"universal":"x64")+"."+suffix))
    const primary=file(ext)
    const second=alt && file(alt)
    const match=current===id && !!primary
    const card=node("article",null,grid,"platform"+(match?" recommended":""))
    if(match) node("span","Your platform",card,"choice")
    const badge=node("div",null,card,"os-icon")
    badge.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="'+path+'"/></svg>'
    node("h2",title,card)
    node("p",arch,card)
    if(primary){
      const action = link(card,"Download ."+ext,primary.browser_download_url,"button"+(match?" primary":""))
      action.setAttribute("aria-label","Download Morn for "+title+" (."+ext+")")
      node("small",(primary.size/1048576).toFixed(1)+" MB",card)
    } else link(card,"Check availability",release.html_url,"button")
    if(second) link(card,"Also available as ."+alt,second.browser_download_url,"alternate")
    else if(id==="macos" && primary) node("span","Universal installer",card,"alternate")
    if(primary){
      const check = node("details",null,card)
      node("summary","Verify download",check)
      for(const a of [primary,second].filter(Boolean)){
        if(/^sha256:[0-9a-f]{64}$/i.test(a.digest||"")) {
          node("code",a.name+" · SHA-256",check)
          node("code",a.digest.slice(7),check)
        }
      }
      const sums=release.assets.find(a=>a.name==="SHA256SUMS.txt")
      link(check,"All checksums",sums?.browser_download_url || release.html_url)
    }
  }
  const update = node("p", "Already have Morn? Open Settings → About → Check for updates. ",root,"upgrade")
  link(update,"What's new", "changelog.html")
  const steps = node("div",null,root,"setup")
  node("h2","Your first launch",steps)
  const cards=node("div",null,steps,"grid")
  for(const [i,[name,text]] of [
    ["Get Morn","Choose the file for your system. Check the source and SHA-256 checksum before opening it."],
    ["Install the launcher","Run the Windows installer, drag Morn into Applications on Mac or mark the Linux AppImage executable."],
    ["Start playing","Sign in with Microsoft, create an instance and press Play. Morn downloads the matching game files and Java runtime."],
  ].entries()){
    const step=node("article",null,cards)
    node("b","0"+(i+1),step)
    node("h3",name,step)
    node("p",text,step)
  }
  const faq=node("div",null,root,"questions")
  node("h2","Common questions",faq)
  for(const [q,a] of [
    ["Do I need to own Minecraft?","Yes. Use a Microsoft account with Java Edition access. Morn is free. The game is sold separately."],
    ["Why is there a security warning?","Preview builds can show an unfamiliar publisher warning on Windows or macOS. Verify the release source and checksum. If you cannot verify the file, stop. Keep your security protections on."],
    ["How do I update an older version?","On 0.9.1, use Settings → Check for updates. On 0.9.0, close Morn and run the matching installer in the same folder. Keep Windows EXE and MSI installations on their original format."],
    ["Can friends join a local server?","The server listens only on this computer. Use Servers → Host locally and join from a matching instance on the same PC."],
  ]){
    const row=node("details",null,faq)
    node("summary",q,row)
    node("p",a,row)
  }
}
async function releases() {
  const log = page === "changelog"
  const root = section(
    log ? "Changelog" : "Download Morn",
    log
      ? "<p>Release notes from GitHub.</p>"
      : "<p>Choose your platform to get started.</p>",
  )
  if (!log) root.className = "downloads"
  if (!repo) {
    node("p", "Local preview. Published builds will appear after GitHub Pages is connected.", root)
    return
  }
  const status = node("p", "Checking GitHub releases…", root)
  try {
    const res = await fetch("https://api.github.com/repos/" + repo + "/releases?per_page=30", {
      signal: AbortSignal.timeout(12000),
    })
    if (!res.ok) throw Error()
    const data = (await res.json()).filter((r) => !r.draft)
    data.sort((a,b) => Date.parse(b.published_at) - Date.parse(a.published_at))
    status.remove()
    if (log) {
      for (const r of data) {
        const card = node("article", null, root, "item")
        link(card, r.name || r.tag_name, r.html_url)
        node("small", " · " + new Date(r.published_at).toLocaleDateString(), card)
        node("div", r.body || "See the release on GitHub.", card, "notes")
      }
      if (!data.length) node("p", "No releases have been published yet.", root)
    } else {
      const release = data.filter(r => r.assets.some(a => a.name === "latest.json"))
        .sort((a,b) => numberOf(b).localeCompare(numberOf(a), "en", {numeric:true}))[0] ?? data[0]
      if (!release) {
        node("p", "Morn is in development. No stable installer has been published yet.", root)
      } else {
        drawDownloads(root, release)
      }
    }
  } catch {
    status.remove()
    node("p", "GitHub release information is unavailable. Check the releases directly.", root)
  }
  link(root, "All GitHub releases", git + "/releases", "button")
}
function privacy() {
  const root = section(
    "Privacy",
    `<p>Morn is maintained by the owner of the GitHub project linked below. This policy covers the launcher and its download site.</p>
    <h2>Files on your device</h2>
    <p>Session history stays on the device and can be paused or cleared in Activity. Equipping a design sends its skin PNG, including any Ears accessories, to Minecraft Services. Players can view the resulting public skin. The launcher stores preferences, public profile details, skin images, game files, backups and recent activity locally. Microsoft refresh credentials use the operating system credential store. Session tokens are held in memory while needed. Sign out in Accounts to remove local sign-in data. Your Microsoft browser session is separate.</p>
    <p>Local files remain until you remove them. Instance deletion moves files to the launcher trash folder. Moving folders leaves a safety copy. Backup counts follow your settings. To remove all local data, sign out, close Morn, then remove its launcher folder, local application data and any copies you made.</p>
    <p>Game notes and saved friend nicknames stay in the launcher’s local web storage. Remove friends in Friends or clear the note text to erase a note. Chat history stays in memory until you remove the contact, switch profiles or exit. Direct chat shares network information with the other participant. Optional Internet mode uses Google STUN for address discovery. Share connection codes privately. Morn does not verify nicknames.</p>
    <p>Morn Companion is optional per instance. At launch up to 64 recent saved skins are copied to a temporary game folder. Mods in that game can read them. Applying a skin sends its PNG and model type directly to Minecraft Services with your game session. Refreshing nearby skins asks Mojang for your public profile and up to three nearby players by UUID. The game may cache textures. Coin balances, sound settings, local cape designs, outfit choices and unlocks stay in the instance under config/morn. Disable the companion in Skins → Emotes to stop sharing the library on future launches.</p>
    <p>Local servers bind to the loopback address on this computer. Their worlds, logs, player names, settings, add-ons and backups are stored locally. Hosting can request server software from Mojang, Fabric or PaperMC and add-ons from Modrinth. Minecraft verifies players online. Install only trusted server code.</p>
    <p>Music files play locally. If you select Spotify, its player and services receive your track choice, searches and connection information. Spotify authentication is separate from Microsoft. Browser sign-in stays with Spotify. Sign out there to end the browser session. On builds with connected playback, use Disconnect or quit Morn to discard the in-memory Spotify access token. Browser and embedded player cookies are managed separately by Spotify and your WebView.</p>
    <h2>Network services</h2>
    <p>Sign-in connects directly to Microsoft, Xbox and Minecraft services. Morn sends the game session to the local Minecraft process. The project website does not collect game tokens. Mods can run with your permissions. Use trusted files only.</p>
    <p>Minecraft, Adoptium, loader repositories, Modrinth and optionally CurseForge receive the requests needed for your downloads. Home requests popular modpacks from Modrinth. Searches include the query and filters. Skin lookup sends the requested username to Mojang. Servers you ping or join receive your connection address. Optional Discord activity shares the instance name with Discord.</p>
    <p>Morn checks GitHub for updates at startup and periodically while open. It downloads a new package only after you choose to update. GitHub hosts the website, downloads, update metadata and issue tracker. Hosts receive connection information, including IP addresses. GitHub retains information under its <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement">privacy statement</a>. This site sets no analytics cookies. Morn sends no automatic crash reports.</p>
    <h2>Support and your choices</h2>
    <p>GitHub issues are public. Remove usernames, files, private server addresses and tokens before posting. Maintainers use reports to resolve bugs and maintain project security. Reports remain in the public project history until removed. Where applicable, the basis for project support and security is legitimate interests. Third-party services may process information in other countries under their own policies.</p>
    <p>You can request access, correction, deletion or restriction of data held by the maintainer, object where applicable, or contact your local data protection authority. Use the private contact below for personal information.</p>`,
  )
  if (contact) link(root, contact, "mailto:" + contact)
  else if (git)
    link(
      root,
      "Contact the repository owner via their GitHub profile",
      "https://github.com/" + repo.split("/")[0],
    )
}
function terms() {
  section(
    "Terms",
    `<p>The Morn source code is licensed under GNU GPL version 3 only. The Morn name and logo are excluded. Third-party components retain their own licenses. See LICENSE in the source repository for permissions and warranty terms.</p>
    <h2>Your account and content</h2><p>You need a valid Microsoft account with Java Edition access. Use the launcher consistently with the <a href="https://www.minecraft.net/eula">Minecraft EULA</a>, <a href="https://www.minecraft.net/usage-guidelines">usage guidelines</a>, applicable Microsoft terms and the licenses of each mod, pack and runtime.</p>
    <p>Morn does not grant rights to Minecraft, its brand, or third-party content. Share only content you are permitted to distribute. Do not use the launcher to bypass authentication.</p>
    <h2>Backups and responsibility</h2><p>Mods, hooks, runtime flags and version changes can affect your computer and saves. Review sources and maintain separate backups. Third-party services may change or become unavailable. The software is provided as is to the extent permitted by law. Your statutory rights remain unaffected.</p>
    <p>${disclaimer}</p>`,
  )
}
function support() {
  const root = section(
    "Support",
    `<h2>Sign-in</h2><p>Use the Microsoft account that owns Java Edition. If registration is rejected, the launcher’s application ID may still require Mojang approval. Never share sign-in codes.</p>
    <h2>Game crashes</h2><p>Open Instances, select the instance and choose Logs. Check the first error and the most recent crash report. Back up the instance before making changes. Try Prepare to repair missing downloads.</p>
    <h2>Report an issue</h2><p>Include the Morn version, OS, loader, game version and reproduction steps. Keep private information out of public reports.</p>`,
  )
  if (git) link(root, "Report on GitHub", git + "/issues/new", "button primary")
}
if (page === "index") home()
else if (page === "privacy") privacy()
else if (page === "terms") terms()
else if (page === "support") support()
else void releases()
document.querySelectorAll(".repo").forEach((a) => {
  if (git) a.href = git
  else a.hidden = true
})
