import { expect, it } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { Cosmetics } from "../components/Cosmetics"
import { emptyFit } from "./locker"
import { LiveShelf } from "../components/LiveShelf"
import { fireflyCat } from "./fireflyCat"
import { Group } from "three"
import model from "../../companion/firefly-cat.json"

const cape = { id:"a", name:"Aurora", image:"data:image/png;base64,AA==", creator:false, model:null }
const pet = { ...cape, id:"b", name:"Moon", model }

it("keeps an empty shelf hidden and switches live items by ID", () => {
  const props = {pick:()=>{},toggle:()=>{},equipped:false,signedIn:true,disabled:false,selected:"a"}
  expect(renderToStaticMarkup(<LiveShelf {...props} items={[]}/>)).toBe("")
  const view = (selected:string, signedIn=true, equipped=false) =>
    renderToStaticMarkup(<LiveShelf {...props} selected={selected} signedIn={signedIn} equipped={equipped} items={[pet,cape]}/>)
  expect(view("a")).toContain("Equip cloak")
  expect(view("b")).toContain("Equip pet")
  expect(view("b",true,true)).toContain("Unequip")
  expect(view("a",false)).toContain("Sign in to equip")
  expect(view("missing")).not.toContain("Equip cloak")
})

it("loads the supplied pet tracks independently of the built-in pet", () => {
  const head = new Group()
  const part = { ...model.parts[0]!, name: "live" }
  const pet = fireflyCat(head, { fps: model.fps, parts:[part] })
  pet.pose(0.25)
  expect(pet.root.children).toHaveLength(1)
  expect(pet.root.children[0]?.name).toBe("live")
})

it("lists regular pets with Goldfish and keeps creator items out of the regular grid", () => {
  const extras = {
    items:[pet,{...pet,id:"special",creator:true,name:"Exclusive pet"}],
    selected:pet.id, pick:()=>{}, toggle:()=>{}, equipped:()=>true, signedIn:true, disabled:false,
  }
  const html=renderToStaticMarkup(<Cosmetics fit={emptyFit} owner={false} chosen={-1} choose={()=>{}}
    save={()=>{}} blocked={false} enabled={true} extras={extras}/>)
  expect(html).toContain("Pets<small>2</small>")
  expect(html).toContain("Goldfish")
  expect(html).toContain("Moon")
  expect(html).toContain("Unequip")
  expect(html).not.toContain("Exclusive pet")
  expect(html).not.toContain("Live items")
})
