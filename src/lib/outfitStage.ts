import * as T from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import type { PlayerObject } from "skinview3d"
import type { Pose } from "./skinMotion"
import type { Outfit } from "./engine"

type Box = [number,number,number,number,number,number,number,number,number,number]
export const boneIndex=(channel:number)=>channel<=15?channel-10:channel===19||channel===20?1:0
export function rainbow(angle:number){
  const v=(offset:number)=>Math.floor(166+88*Math.sin(angle+offset))
  return v(0)<<16 | v(2.0944)<<8 | v(4.1888)
}

// Rig channels and pivots are shared with the Minecraft OutfitRenderer.
// skinview3d faces positive Z, so rotations about X and Y are mirrored.
export function mountOutfit(player:PlayerObject,item:Outfit,roots:T.Group[],
    moves:((t:number,p:Pose,reduced:boolean)=>void)[]){
  const s=player.skin
  const bones=[s.body,s.head,s.rightArm,s.leftArm,s.rightLeg,s.leftLeg]
  const groups=new Map<number,Box[]>()
  for(const box of item.boxes as Box[]){
    const key=box[7]*2+Number(box[9]!==0)
    if(!groups.has(key))groups.set(key,[])
    groups.get(key)!.push(box)
  }
  for(const [key,boxes] of groups){
    const ch=boxes[0]![7],bone=boneIndex(ch)
    const side=ch===16?-1:1
    const pivot=new T.Vector3()
    if(ch===16||ch===17)pivot.set(side*2.4,-3,-3.5)
    if(ch===18)pivot.set(0,-9,-2.7)
    if(ch===20)pivot.set(-4.8,10.4,2.5)
    if(ch===21||ch===22)pivot.set(0,-10.6,-3)
    const joint=new T.Group()
    joint.name="outfit-"+ch
    joint.position.copy(pivot)
    if(bone===0)joint.position.y+=6
    bones[bone]!.add(joint)
    roots.push(joint)
    const pieces=boxes.map(([x,y,z,w,h,d,rgb])=>{
      const g=new T.BoxGeometry(w,h,d)
      g.translate(x-pivot.x,y-pivot.y,-z-pivot.z)
      const c=new T.Color(rgb),colors=new T.Float32BufferAttribute(new Float32Array(72),3)
      for(let i=0;i<24;i++)colors.setXYZ(i,c.r,c.g,c.b)
      g.setAttribute("color",colors)
      return g
    })
    const geometry=mergeGeometries(pieces)
    pieces.forEach(g=>g.dispose())
    const mat=key%2?new T.MeshBasicMaterial({vertexColors:true})
      :new T.MeshStandardMaterial({vertexColors:true,roughness:.69,metalness:.09})
    joint.add(new T.Mesh(geometry,mat))
    const pos=geometry.getAttribute("position"),colors=geometry.getAttribute("color")
    const start=pos.clone(),c=new T.Color()
    const dynamic=boxes.map((a,i)=>({a,i})).filter(({a})=>a[9]>=2)
    moves.push((seconds,p,reduced)=>{
      const t=reduced?0:seconds,walk=reduced?0:Math.min(1,Math.abs(p.legX)*1.5)
      if(ch===16||ch===17)joint.rotation.y=side*(.32+.25*Math.sin(3.4*t))
      if(ch===18)joint.rotation.set(-.075*Math.sin(3.4*t)-.09*walk,-.23*Math.sin(2.1*t),.065*Math.sin(2.7*t))
      if(ch===20)joint.rotation.set(-.12*Math.sin(3.8*t)+.2*walk,0,.085*Math.sin(3*t))
      if(ch===21||ch===22)joint.rotation.x=.13+.36*walk-.07*Math.sin(3*t+ch)
      let tint=false,move=false
      for(const {a,i} of dynamic){
        const [x,y]=a,fx=a[9]
        if(fx===2){
          c.setHex(rainbow(t*2.2+x*.43+a[2]*.31))
          for(let j=24*i;j<24*i+24;j++)colors.setXYZ(j,c.r,c.g,c.b)
          tint=true
          continue
        }
        const phase=(t*1.4+Math.abs(x)*.38)%1
        const shift=.18*Math.sin(10*t+y*1.2+x)
        const dx=fx===3?.35*Math.sin(phase*6.28):0,dy=fx===3?phase*2.6:shift
        const sx=fx===3?1-phase*.85:1,sy=fx===3?sx:1+shift*.7/a[4]
        for(let j=24*i;j<24*i+24;j++){
          pos.setX(j,x-pivot.x+dx+(start.getX(j)-x+pivot.x)*sx)
          pos.setY(j,y-pivot.y+dy+(start.getY(j)-y+pivot.y)*sy)
        }
        move=true
      }
      if(tint)colors.needsUpdate=true
      if(move)pos.needsUpdate=true
    })
  }
}
