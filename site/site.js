"use strict"
const { repo, contact, donationUrl } = window.MORN
const git = repo ? "https://github.com/" + repo : ""
const main = document.querySelector("main")
const page = document.body.dataset.page
const disclaimer =
  "Not an official Minecraft product, not approved by or associated with Mojang or Microsoft."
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
const menu = document.getElementById("menu")
function toggleMenu(open) {
  menu.setAttribute("aria-expanded", String(open))
  document.getElementById("pages").classList.toggle("open", open)
}
menu.onclick = () => toggleMenu(menu.getAttribute("aria-expanded") !== "true")
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && menu.getAttribute("aria-expanded")==="true") {
    toggleMenu(false)
    menu.focus()
  }
})
document.addEventListener("click", event => {
  if (!event.target.closest(".mast")) toggleMenu(false)
})
const icon = path => '<svg aria-hidden="true" class="icon" viewBox="0 0 24 24"><path d="'+path+'"/></svg>'

const {art,cloaks} = window.MORN
const texture = n => "companion/art/cloth"+n+".png"
const renderer = () => import(new URL(window.MORN.player, document.baseURI).href)
document.body.style.setProperty("--grove",'url("'+art.grove+'")')
function featureArt(key) {
  if(key==="cape") return [2,4,0].map(i=>'<img src="'+texture(i)+'" alt="">').join("")
  return '<img loading="lazy" src="'+art[key]+'" alt="">'
}
function locker() {
  const figure = document.getElementById("player")
  const flat = document.getElementById("cloak")
  const container = figure.closest(".locker")
  const caption = container.querySelector("output")
  let current = 0, preview
  function fallback() {
    preview = null
    figure.hidden = true
    flat.hidden = false
  }
  function choose(n) {
    current = (n+cloaks.length)%cloaks.length
    flat.src=texture(current)
    figure.setAttribute("aria-label",cloaks[current]+" on _sp0x3I_. Drag or use the arrow keys to rotate.")
    caption.textContent=cloaks[current]
    for (const link of document.querySelectorAll(".hero .secondary,.feature.cape")) {
      link.href=current ? "cape-studio?cloak="+current : "cape-studio"
    }
    if(preview) preview.wear(current).catch(fallback)
  }
  choose(0)
  container.querySelector(".prev").onclick=()=>choose(current-1)
  container.querySelector(".next").onclick=()=>choose(current+1)
  renderer().then(module=>module.mount(figure)).then(player=>{
    preview=player
    figure.hidden=false
    flat.hidden=true
    if(current) choose(current)
  }).catch(fallback)
}
function home() {
  const down = icon("M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4")
  const brush = icon("m8 14 10-11a2.2 2.2 0 0 1 3 3L10 16M3 21c2-2 0-6 4-7 5-1 6 7-4 7Z")
  const arrow = icon("M4 12h16m-6-6 6 6-6 6")
  const cards = [
    ["valley","Instances","Keep your worlds separate, switch loaders and find compatible mods on Modrinth.","Get the launcher","download"],
    ["cape","Cape Studio","Paint a cape, try an animation and see it on a player before you download it.","Design a cape","cape-studio"],
    ["village","Local servers","Host a Vanilla, Fabric or Paper server on your PC and back up its world.","Hosting guide","support#hosting"],
  ]
  main.innerHTML = `<section class="hero">
    <img class="panorama" src="${art.sunset}" alt="" fetchpriority="high">
    <div class="wrap">
    <div class="locker" role="group" aria-label="Morn Locker">
      <div class="rack">
        <img id="cloak" alt="" src="${texture(0)}">
        <canvas hidden id="player" width="780" height="1000"></canvas>
      </div>
      <div class="picker">
        <button class="prev" aria-label="Previous cloak">${icon("m15 6-6 6 6 6")}</button>
        <output aria-live="polite"></output>
        <button class="next" aria-label="Next cloak">${icon("m9 6 6 6-6 6")}</button>
      </div>
    </div>
      <div class="kicker"><img width="23" height="23" alt="" src="${art.grass}"> Minecraft Java Edition</div>
      <h1>Minecraft,<br><em>your way.</em></h1>
      <p>Manage mods, switch worlds and design your own cape in Morn, a free, independently developed launcher.</p>
      <div class="controls">
        <a class="button primary" href="download">${down} Download Morn</a>
        <a class="button secondary" href="cape-studio">${brush} Cape Studio</a>
      </div>
      <span class="availability">Available for Windows, macOS and Linux</span>
    </div>
    <a class="scroll" href="#features" aria-label="Explore Morn">${icon("m5 9 7 7 7-7")}</a>
  </section>
  <section class="wrap showcase" id="features">
    <h2>Inside Morn</h2>
    <div class="grid">${cards.map(([key,name,body,cta,target])=>`
      <a class="feature ${key}" href="${target}">
        <div class="art">${featureArt(key)}</div>
        <div class="copy"><h3>${name}</h3><p>${body}</p><span>${cta} ${arrow}</span></div>
      </a>`).join("")}
    </div>
  </section>
  <section class="wrap support-strip"><div><h2>Help Morn grow</h2><p>Morn is free to use. Voluntary donations help us improve the launcher and build better resources for everyone.</p></div><a class="button primary" href="donate">Support Morn</a></section>
  <section class="wrap faq"><div><h2>Common questions</h2><a href="support">Visit support ${arrow}</a></div>
  <div>
    <details><summary>How do I wear my cape?</summary><p>Open <a href="cape-studio">Cape Studio</a>, download the .morncloak file, import it in Morn’s Locker → My cloaks, and equip it. Enable Morn Companion in a supported Fabric instance. The cloak is private to your profile on this device.</p></details>
    <details><summary>Do I need to own Minecraft?</summary><p>Yes. Use a Microsoft account with verified Java Edition access. Morn does not include Minecraft, offer cracked accounts or bypass ownership checks.</p></details>
    <details><summary>Where are my worlds?</summary><p>Open Instances, select a game and click the folder icon. Saves live in that instance’s saves folder. Keep a separate copy before changing Minecraft versions.</p></details>
    <details><summary>Can I import a modpack?</summary><p>Use Instances → Import for supported Modrinth packs, CurseForge ZIPs and Prism folders. CurseForge downloads require a local API key. Install only files you trust.</p></details>
    <details><summary>What does it cost?</summary><p>Morn is free. Minecraft ownership, paid servers and other third-party services are separate.</p></details>
    <details><summary>Who makes Morn?</summary><p>Morn is an independent project. Morn’s registered AppID is approved by Mojang Enforcement for Minecraft Java Edition service API access. ${disclaimer}</p></details>
  </div></section>`
  for(const el of main.querySelectorAll("img[src^='https://resources.download.minecraft.net/']")) {
    el.addEventListener("error",()=>{el.hidden=true},{once:true})
    if(el.complete && !el.naturalWidth) el.hidden=true
  }
  locker()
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
  link(update,"What's new", "changelog")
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
// GitHub release notes are untrusted text. Format headings, lists and inline
// emphasis without interpreting HTML, arbitrary URLs or embedded images.
function drawNotes(card, body) {
  const notes = node("div", null, card, "notes")
  let list
  for (let line of (body || "See the release on GitHub.").split(/\r?\n/)) {
    line = line.trim()
    if (!line) { list=null; continue }
    const bullet = /^[-*] /.test(line)
    if (bullet) list ??= node("ul", null, notes)
    else list = null
    const heading = /^#{1,6} /.test(line)
    const row = node(bullet ? "li" : heading ? "h3" : "p", null, list || notes)
    for (const piece of line.replace(/^(?:#{1,6}|[-*]) /,"").split(/(\*\*[^*]+\*\*|`[^`]+`)/g)) {
      if (piece.startsWith("**") && piece.endsWith("**")) node("strong", piece.slice(2,-2), row)
      else if (piece.startsWith("`") && piece.endsWith("`")) node("code", piece.slice(1,-1), row)
      else row.append(piece)
    }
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
        drawNotes(card,r.body)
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
    <h2>Cape Studio</h2><p>Your browser processes images, previews and cloak exports locally. The editor does not upload designs. Importing a cloak into Morn stores it locally for your signed-in Minecraft profile. If you enter a Minecraft username to preview its public skin, the browser sends that username and the resolved player ID to <a href="https://allmcskins.com/api" rel="noopener noreferrer">AllMCSkins</a>, a third-party skin lookup service. To keep an editable copy, save the PNG before leaving.</p>
    <h2>Files on your device</h2>
    <p>Session history stays on the device and can be paused or cleared in Activity. Equipping a design sends its skin PNG, including any Ears accessories, to Minecraft Services. Players can view the resulting public skin. The launcher stores preferences, public profile details, skin images, game files, backups and recent activity locally. Optional full-instance backup and recovery saves your instance folders and account-specific recovery preference in your own OneDrive, not Morn servers. Once enabled, backups run automatically while Morn is running, and missing instances are restored after reinstall when you sign in to the same Minecraft profile and OneDrive. Disable recovery in Settings. Microsoft refresh credentials use the operating system credential store. Session tokens are held in memory while needed. Sign out in Accounts to remove local sign-in data. Your Microsoft browser session is separate.</p>
    <p>Local files remain until you remove them. Instance deletion moves files to the launcher trash folder. Moving folders leaves a safety copy. Backup counts follow your settings. To remove all local data, sign out, close Morn, then remove its launcher folder, local application data and any copies you made.</p>
    <p>Game notes and saved friend nicknames stay in the launcher’s local web storage. Remove friends in Friends or clear the note text to erase a note. Chat history stays in memory until you remove the contact, switch profiles or exit. Direct chat shares network information with the other participant. Optional Internet mode uses Google STUN for address discovery. Share connection codes privately. Morn does not verify nicknames.</p>
    <p>Morn Companion is optional per instance. At launch up to 64 recent saved skins are copied to a temporary game folder. Mods in that game can read them. Applying a skin sends its PNG and model type directly to Minecraft Services with your game session. Refreshing nearby skins asks Mojang for your public profile and up to three nearby players by UUID. The game may cache textures. Coin balances, display settings, local cape designs, outfit choices and unlocks stay in the instance under config/morn. Disable the companion in Skins → In game to stop sharing the library on future launches.</p>
    <p>Local servers bind to the loopback address on this computer. Their worlds, logs, player names, settings, add-ons and backups are stored locally. Hosting can request server software from Mojang, Fabric or PaperMC and add-ons from Modrinth. Minecraft verifies players online. Install only trusted server code.</p>
    <p>Music files play locally. If you select Spotify, its player and services receive your track choice, searches and connection information. Spotify authentication is separate from Microsoft. Browser sign-in stays with Spotify. Sign out there to end the browser session. On builds with connected playback, use Disconnect or quit Morn to discard the in-memory Spotify access token. Browser and embedded player cookies are managed separately by Spotify and your WebView.</p>
    <h2>Network services</h2>
    <p>Sign-in connects directly to Microsoft, Xbox and Minecraft services. Morn sends the game session to the local Minecraft process. The project website does not collect game tokens. Mods can run with your permissions. Use trusted files only.</p>
    <p>Minecraft, Adoptium, loader repositories, Modrinth and optionally CurseForge receive the requests needed for your downloads. Home requests popular modpacks from Modrinth. Searches include the query and filters. Skin lookup sends the requested username to Mojang. Servers you ping or join receive your connection address. Optional Discord activity shares the instance name with Discord.</p>
    <p>Morn checks GitHub for updates at startup and periodically while open. It downloads a new package only after you choose to update. GitHub hosts the website, downloads, update metadata and issue tracker. Hosts receive connection information, including IP addresses. GitHub retains information under its <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement">privacy statement</a>. The website loads Minecraft panoramas from Minecraft’s asset server. Your browser sends that server a standard image request without a referring URL. This site sets no analytics cookies. Morn sends no automatic crash reports.</p>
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
    `<p>Future releases after Morn 0.9.46 are developed privately and their original Morn-owned materials are distributed under the <a href="https://github.com/sp0x3l3-dev/Morn/blob/main/MORN-LICENSE.txt">Morn proprietary software licence</a>. This is not a withdrawal of the GNU GPL version 3 rights for historical releases and source snapshots through 0.9.46. The Morn name and logo remain separately protected. Third-party components retain their respective licences and statutory rights.</p>
    <h2>Your account and content</h2><p>You need a valid Microsoft account with Java Edition access. Use the launcher consistently with the <a href="https://www.minecraft.net/eula">Minecraft EULA</a>, <a href="https://www.minecraft.net/usage-guidelines">usage guidelines</a>, applicable Microsoft terms and the licenses of each mod, pack and runtime.</p>
    <p>Morn does not grant rights to Minecraft, its brand, or third-party content. Share only content you are permitted to distribute. Do not use the launcher to bypass authentication.</p>
    <h2>Backups and responsibility</h2><p>Mods, hooks, runtime flags and version changes can affect your computer and saves. Review sources and maintain separate backups. Third-party services may change or become unavailable. The software is provided as is to the extent permitted by law. Your statutory rights remain unaffected.</p>
    <p>${disclaimer}</p>`,
  )
}
function support() {
  const root = section(
    "Support",
    `<h2>Sign-in</h2><p>Use the Microsoft account that owns Java Edition. The registered Morn AppID has been accepted onto the Java Edition service API allowlist. This is approval for API access, not product endorsement. If sign-in fails, check the application configuration and service status. Never share sign-in codes.</p>
    <h2>Custom capes</h2><p>Open <a href="cape-studio">Cape Studio</a> to draw a design, import an image or try the Morn template. Save a PNG for editing and download the .morncloak file to import into Morn’s My cloaks collection. Custom designs appear in the in-game Cloaks list with Morn Companion; no resource pack or replacement of existing designs is needed.</p>
    <h2 id="hosting">Host a local server</h2><p>In Morn, choose <b>Servers → Host locally → New server</b>. Select Vanilla, Fabric or Paper, choose a version and create the server. Review the Minecraft EULA before starting it. Once the console shows that the server is ready, launch an instance with the same version. In Minecraft, choose <b>Multiplayer → Direct Connection</b> and enter the local address and port shown by Morn.</p><p>Local servers accept connections from this computer only. Stop the server before restoring a backup or changing add-ons.</p>
    <h2>Game crashes</h2><p>Open Instances, select the instance and choose Logs. Check the first error and the most recent crash report. Back up the instance before making changes. Try Prepare to repair missing downloads.</p>
    <h2>Report an issue</h2><p>Include the Morn version, OS, loader, game version and reproduction steps. Keep private information out of public reports.</p>`,
  )
  if (git) link(root, "Report on GitHub", git + "/issues/new", "button primary")
}
function donate() {
  main.innerHTML = `<section class="text donation">
    <div class="donation-intro"><h1>Support Morn</h1>
    <p>Morn is a free, independent Minecraft launcher. If you enjoy using it and would like to help it grow, a voluntary contribution can make a real difference.</p><div id="donation-action"></div></div>
    <h2>What your support can help fund</h2>
    <div class="donation-grid">
      <article><h3>Development</h3><p>New features, cleaner interfaces, performance improvements and bug fixes.</p></article>
      <article><h3>Better resources</h3><p>Build and testing infrastructure, hosting and project tools.</p></article>
      <article><h3>Community support</h3><p>Documentation, more reliable releases and time to help players.</p></article>
    </div>
    <h2>No payment required</h2>
    <p>Donations are entirely optional. Morn's normal launcher features remain free. A donation does not purchase Minecraft, a cosmetic, a support priority or guaranteed future features.</p>
    <h2>Other ways to help</h2><p>Report bugs, suggest improvements, contribute code and share feedback. Every contribution matters, whether or not it involves money.</p><div id="donation-alternatives" class="controls"></div>
  </section>`
  const action = document.getElementById("donation-action")
  if (donationUrl) {
    const button = link(action, "Make a voluntary donation", donationUrl, "button primary")
    button.rel = "noopener noreferrer"
    node("p", "You'll be taken to the external donation provider to choose your amount. Morn does not collect payment card details.", action, "donation-note")
  } else {
    node("p", "Online donations are not open yet. Thank you for wanting to support us!", action, "donation-note")
  }
  const alternatives = document.getElementById("donation-alternatives")
  link(alternatives, "Get help or share feedback", "support", "button")
  if (git) link(alternatives, "Contribute on GitHub", git, "button")
}
if (page === "index") home()
else if (page === "privacy") privacy()
else if (page === "terms") terms()
else if (page === "support") support()
else if (page === "donate") donate()
else if(page === "download" || page === "changelog") void releases()
document.querySelectorAll(".repo").forEach((a) => {
  if (git) a.href = git
  else a.hidden = true
})
