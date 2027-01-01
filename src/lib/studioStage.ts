import * as T from "three"
import shop from "../../companion/shop.json"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import type { PlayerObject } from "skinview3d"
import { cloth, closet, retainedItem } from "./locker"
import { sculptGeometry, sculptKind } from "./cosmeticGeometry"
import { licensedItems, licensedGeometry } from "./licensedModels"
import type { Pose } from "./skinMotion"
import { moonOpacity } from "./skinMotion"
import { bendCloth, capeAnchor, capeDepth, capeLength, capeWidth, createCapeMotion } from "./capeMotion"
export { capeCurve } from "./capeMotion"
import { swimmingGoldfish } from "./goldfishMotion"

export type CreatorPrint = { image: string; glow: string }

type Model=typeof closet[number]
type Box=[number,number,number,number,number,number,number,number,number]
export function buildLook(player:PlayerObject, redraw:()=>void) {
  const roots:T.Group[]=[], sheets:T.Texture[]=[], moves:((t:number,p:Pose,reduced:boolean)=>void)[]=[]
  let key=""
  function clear(){
    for(const obj of roots){
      obj.removeFromParent()
      obj.traverse(mesh=>{
        if(mesh instanceof T.Mesh){
          mesh.geometry.dispose()
          mesh.material.dispose()
        }
      })
    }
    for(const map of sheets)map.dispose()
    roots.length=sheets.length=moves.length=0
    key=""
  }
  function add(model:Model,index:number,creator?:CreatorPrint){
    const root=new T.Group()
    roots.push(root)
    if(model.bone==="head")player.skin.head.add(root)
    else {player.skin.body.add(root);root.position.y=6}
    const licensed=licensedItems[index]
    if(licensed){
      const material=()=>new T.MeshStandardMaterial({vertexColors:true,roughness:.62,metalness:.08,side:T.DoubleSide})
      if(licensed.motion==="orbit"){
        for(const [x,y,z,w,h,d,rgb] of model.boxes as Box[]){
          const mesh=new T.Mesh(licensedGeometry(licensed,[w,h,d],rgb),material())
          mesh.position.set(x,y,-z);root.add(mesh)
        }
        moves.push(t=>{root.rotation.y=t*1.5;root.position.y=6+.6*Math.sin(t*2)})
      }else{
        const mesh=new T.Mesh(licensedGeometry(licensed),material())
        mesh.position.set(licensed.center[0]!,licensed.center[1]!,-licensed.center[2]!)
        root.add(mesh)
        if(licensed.motion==="swim"){
          const swim=swimmingGoldfish(mesh)
          moves.push((t,_pose,reduced)=>swim(reduced?0:t))
        }
        if(licensed.motion==="bob")moves.push(t=>mesh.position.y=licensed.center[1]!+.83*Math.sin(t*1.8))
      }
      if(licensed.motion!=="suit")return
    }
    const groups=new Map<number,T.BufferGeometry[]>()
    for(const [x,y,z,w,h,d,rgb,channel,pattern] of model.boxes as Box[]){
      if(licensed?.motion==="suit"&&channel===10)continue
      if(model.group==="Cloaks"){
        root.position.z=-capeAnchor
        const map=pattern>=0?new T.TextureLoader().load(creator?.image??cloth(pattern),redraw):null
        if(map){
          map.colorSpace=T.SRGBColorSpace;map.magFilter=T.NearestFilter
          map.minFilter=T.LinearFilter;map.generateMipmaps=false
          sheets.push(map)
          if(pattern>=5)map.repeat.y=1/16
        }
        const body=new T.BoxGeometry(capeWidth,capeLength,capeDepth,1,capeLength,1)
        const print=new T.PlaneGeometry(capeWidth,capeLength,1,capeLength).rotateY(Math.PI)
        const lining=bendCloth(body,0),outer=bendCloth(print,-capeDepth/2-.006)
        root.add(new T.Mesh(body,new T.MeshStandardMaterial({color:rgb,roughness:.86})))
        root.add(new T.Mesh(print,new T.MeshBasicMaterial({map,color:map?0xffffff:rgb})))
        if(creator){
          // Only the artwork differs. Share the outer surface, including its bends.
          const mask=new T.TextureLoader().load(creator.glow,redraw)
          mask.colorSpace=T.SRGBColorSpace;mask.magFilter=T.NearestFilter
          mask.minFilter=T.LinearFilter;mask.generateMipmaps=false
          sheets.push(mask)
          const glow=new T.MeshBasicMaterial({map:mask,transparent:true,depthWrite:false,
            toneMapped:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
          root.add(new T.Mesh(print,glow))
          moves.push((t,_pose,reduced)=>{glow.opacity=moonOpacity(t,reduced)})
        }
        const motion=createCapeMotion()
        moves.push((t,p,reduced)=>{
          if(map&&pattern>=5)map.offset.y=(15-(reduced?0:Math.floor(t*10)%16))/16
          const rows=motion(t,p.cape,reduced)
          lining(rows);outer(rows)
        })
        continue
      }
      const geo=model.slot==="wings"
        ? new T.BoxGeometry(w,h,d)
        : sculptGeometry(sculptKind(model,w,h,d,pattern),w,h,d,rgb)
      if(model.slot==="wings"){
        const color=new T.Color(rgb)
        const buffer=new T.Float32BufferAttribute(new Float32Array(geo.getAttribute("position").count*3),3)
        for(let i=0;i<buffer.count;i++)buffer.setXYZ(i,color.r,color.g,color.b)
        geo.setAttribute("color",buffer)
      }
      geo.translate(x,y,-z)
      if(!groups.has(channel))groups.set(channel,[])
      groups.get(channel)!.push(geo)
      if(pattern<0)continue
      const map=new T.TextureLoader().load(cloth(pattern),redraw)
      map.colorSpace=T.SRGBColorSpace;map.magFilter=T.NearestFilter
      map.minFilter=T.LinearFilter;map.generateMipmaps=false
      sheets.push(map)
      if(pattern>=5){
        map.repeat.y=1/16
        moves.push(t=>map.offset.y=(15-Math.floor(t*10)%16)/16)
      }
      const print=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,transparent:true,alphaTest:.05}))
      print.position.set(x,y,-z-Math.sign(z)*(d/2+.025))
      if(z>0)print.rotation.y=Math.PI
      root.add(print)
    }
    for(const [channel,parts] of groups){
      const geometry=mergeGeometries(parts)
      parts.forEach(g=>g.dispose())
      const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:model.group==="Bodywear"?.39:model.group==="Auras"?.24:.58,metalness:model.slot==="neck"||model.group==="Auras"?.38:.12}))
      if(model.bone==="suit"){
        const bones=[player.skin.body,player.skin.head,player.skin.rightArm,player.skin.leftArm,player.skin.rightLeg,player.skin.leftLeg]
        const part=bones[channel-10]
        const joint=new T.Group()
        roots.push(joint)
        part?.add(joint)
        if(channel===10||channel>=12)joint.position.y=6
        joint.add(mesh)
      }else root.add(mesh)
      if(channel===6)moves.push(t=>{mesh.rotation.y=t*1.5;mesh.position.y=.6*Math.sin(t*2)})
      if(Math.abs(channel)===2){
        const s=Math.sign(channel)
        mesh.position.set(s*2.45,-2,-2.74)
        geometry.translate(-mesh.position.x,2,2.74)
        moves.push((t,_pose,reduced)=>mesh.rotation.y=s*(.28+.22*Math.sin(reduced?0:t*2.2)))
      }
      if(channel===3){
        geometry.computeBoundingBox()
        const y=geometry.boundingBox!.max.y
        geometry.translate(0,-y,0);mesh.position.y=y
        moves.push(t=>mesh.scale.y=1+.47*Math.sin(26*t))
      }
      if(channel===4||channel===5)moves.push(t=>mesh.position.y=.83*Math.sin(t*1.8)+(channel===5?.57*Math.sin(t*8.2):0))
    }
  }
  return {
    reset(){
      clear()
    },
    mount(gear:number[],creator?:CreatorPrint,shopId?:string){
      const next=JSON.stringify([gear,creator,shopId])
      if(next===key)return
      clear()
      key=next
      // Use the standard 10 × 16 cloak as the template. Never stack two back items.
      if(creator)add(closet[0]!,0,creator)
      const preview=shop.find(item=>item.customId===shopId)
      if(preview)add(preview,-1)
      for(const i of gear){
        const item=closet[i]
        if(retainedItem(i)&&item&&!(creator&&item.slot==="back"))add(item,i)
      }
    },
    pose(t:number,p:Pose,reduced=false){moves.forEach(fn=>fn(t,p,reduced))}
  }
}
