import {readFileSync} from "node:fs"
import {expect,it,vi} from "vitest"
import {invoke} from "@tauri-apps/api/core"
import {run,offlineSupported} from "./engine"
import {defaults} from "./home"

vi.mock("@tauri-apps/api/core",()=>({invoke:vi.fn(),isTauri:()=>false}))

it("keeps every Rust operation in the typed React contract",()=>{
  const actions=readFileSync(new URL("../../src-tauri/src/engine/mod.rs",import.meta.url),"utf8")
    .split("pub enum Action {")[1]?.split("}")[0]?.replaceAll("#[cfg(debug_assertions)]","").split(",").map(s=>s.trim()).filter(Boolean)
    .map(s=>s[0]?.toLowerCase()+s.slice(1)).sort()
  const source=readFileSync(new URL("./engine.ts",import.meta.url),"utf8")
  const types=source.slice(source.indexOf("type Queries ="),source.indexOf("type Op ="))
  const names=Array.from(types.matchAll(/^  (\w+): \[/gm),m=>m[1]).sort()
  expect(actions).toEqual(names)
})
it("does not put Microsoft credentials into launch requests",async()=>{
  vi.mocked(invoke).mockResolvedValueOnce(null)
  await run("launch","id",{quick:"world:My world"})
  expect(invoke).toHaveBeenLastCalledWith("operate",{request:{action:"launch",id:"id",args:{quick:"world:My world"}}})
})
it("starts with a vanilla profile and no user-supplied code",()=>{
  const i=defaults()
  expect([i.loader,i.pre,i.post,i.jvm,i.java,i.env]).toEqual(["Vanilla","","","","",""])
})

it("installs a pack with an empty library and no target loader",async()=>{
  vi.mocked(invoke).mockResolvedValueOnce("new-id").mockResolvedValueOnce({instances:[]})
  const args={project:"1KVo5zza",version:"K0lc692U"}
  expect(await run("installPack","",args)).toBe("new-id")
  expect(invoke).toHaveBeenCalledWith("operate",{request:{action:"installPack",id:"",args}})
})

it("requests an explicit OptiFine loader build without exposing a local path",async()=>{
  vi.mocked(invoke).mockResolvedValueOnce("new-id").mockResolvedValueOnce({instances:[]})
  const args={version:"1.21.11",loader:"Forge" as const,loaderVersion:"61.0.8"}
  expect(await run("importOptifine","",args)).toBe("new-id")
  expect(invoke).toHaveBeenCalledWith("operate",{request:{action:"importOptifine",id:"",args}})
})


it("supports modern vanilla singleplayer, not modded or legacy versions", () => {
  expect(offlineSupported({loader:"Vanilla",version:"1.21.11"})).toBe(true)
  expect(offlineSupported({loader:"Vanilla",version:"26.3"})).toBe(true)
  expect(offlineSupported({loader:"Fabric",version:"26.3"})).toBe(false)
  expect(offlineSupported({loader:"Vanilla",version:"1.20.6"})).toBe(false)
  expect(offlineSupported({loader:"Vanilla",version:"26.3-pre1"})).toBe(false)
})

it("routes offline launches without credential or multiplayer arguments",async()=>{
  vi.mocked(invoke).mockResolvedValueOnce(null)
  await run("offlineLaunch","id",{quick:"world:My world"})
  expect(invoke).toHaveBeenLastCalledWith("operate",{request:{action:"offlineLaunch",id:"id",args:{quick:"world:My world"}}})
})
