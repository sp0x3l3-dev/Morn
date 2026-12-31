import * as T from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import type { PlayerObject } from "skinview3d"
import { cloth, closet, retainedItem } from "./locker"
import { sculptGeometry, sculptKind } from "./cosmeticGeometry"
import { licensedItems, licensedGeometry } from "./licensedModels"
import type { Pose } from "./skinMotion"
import { capeDepth, moonOpacity } from "./skinMotion"
import { swimmingGoldfish } from "./goldfishMotion"

export type CreatorPrint = { image: string; glow: string }

type Model=typeof closet[number]
type Box=[number,number,number,number,number,number,number,number,number]
// Bend the lining and the animated print along the same sixteen fixed-length strips.
export function capeCurve(t:number,stride:number){
  const rows=[{y:0,z:0}]
  for(let i=0;i<16;i++){
    const u=i/15, motion=Math.max(0,Math.min(1,stride))
    const angle=Math.max(.04,Math.min(1.38,.13+.88*motion-(.045+.48*motion)*u+
      (.009+.15*motion)*u*Math.sin(t*(4.8+2.4*motion)-u*7.6)+.03*motion*u*Math.sin(t*12-u*12.4)))
    rows.push({y:rows[i]!.y-Math.cos(angle),z:rows[i]!.z-Math.sin(angle)})
  }
  return rows
}
function bendCloth(geometry:T.BufferGeometry,depth:number){
  const vertex=geometry.getAttribute("position")
  const original=vertex.clone()
  geometry.boundingSphere=new T.Sphere(new T.Vector3(0,-8,0),14)
  return (rows:ReturnType<typeof capeCurve>)=>{
    for(let i=0;i<vertex.count;i++){
      const index=Math.round(8-original.getY(i))
      const row=rows[index]!, before=rows[Math.max(0,index-1)]!, after=rows[Math.min(16,index+1)]!
      const angle=Math.atan2(before.z-after.z,before.y-after.y)
      const offset=original.getZ(i)+depth
      vertex.setXYZ(i,original.getX(i),row.y-offset*Math.sin(angle),row.z+offset*Math.cos(angle))
    }
    vertex.needsUpdate=true
    geometry.computeVertexNormals()
  }
}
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
        root.position.z=-3.36
        const map=pattern>=0?new T.TextureLoader().load(creator?.image??cloth(pattern),redraw):null
        if(map){
          map.colorSpace=T.SRGBColorSpace;map.magFilter=T.NearestFilter
          map.minFilter=T.LinearFilter;map.generateMipmaps=false
          sheets.push(map)
          if(pattern>=5)map.repeat.y=1/16
        }
        const body=new T.BoxGeometry(w,h,capeDepth,1,16,1)
        const print=new T.PlaneGeometry(w,h,1,16).rotateY(Math.PI)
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
        moves.push((t,p)=>{
          if(map&&pattern>=5)map.offset.y=(15-Math.floor(t*10)%16)/16
          const rows=capeCurve(t,Math.max((p.cape-.25)*1.7,Math.abs(p.leftStep-p.rightStep),.6*Math.abs(p.legX)))
          lining(rows);outer(rows)
        })
        continue
      }
      const geo=sculptGeometry(sculptKind(model,w,h,d,pattern),w,h,d,rgb)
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
        moves.push(t=>mesh.rotation.y=s*(.28+.22*Math.sin(t*2.2)))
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
    mount(gear:number[],creator?:CreatorPrint){
      const next=JSON.stringify([gear,creator])
      if(next===key)return
      clear()
      key=next
      // Use the standard 10 × 16 cloak as the template. Never stack two back items.
      if(creator)add(closet[0]!,0,creator)
      for(const i of gear){
        const item=closet[i]
        if(retainedItem(i)&&item&&!(creator&&item.slot==="back"))add(item,i)
      }
    },
    pose(t:number,p:Pose,reduced=false){moves.forEach(fn=>fn(t,p,reduced))}
  }
}
