import {readFileSync} from "node:fs"
import {expect,it,vi} from "vitest"
import {invoke} from "@tauri-apps/api/core"
import {run} from "./engine"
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
