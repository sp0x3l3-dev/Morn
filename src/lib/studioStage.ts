import * as T from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import type { PlayerObject } from "skinview3d"
import { cloth, closet, instruments, routines } from "./locker"
import type { Motion, Pose } from "./skinMotion"

// Divide each of the four side UV islands at pixel row 6. Keep the top
// and bottom faces closed, including on slim arms and transparent sleeves.
export function segment(source:T.Mesh, lower:boolean) {
  const geometry=source.geometry.clone()
  const uv=geometry.getAttribute("uv")
  for(const face of [0,1,4,5]){
    for(let j=0;j<2;j++){
      const a=face*4+j, b=a+2
      uv.setXY(lower?a:b,(uv.getX(a)+uv.getX(b))/2,(uv.getY(a)+uv.getY(b))/2)
    }
  }
  const part=new T.Mesh(geometry,source.material)
  part.scale.copy(source.scale)
  part.scale.y*=.5
  part.position.y=lower?-3:3
  return part
}
export function articulate(player:PlayerObject){
  const {rightArm,leftArm,rightLeg,leftLeg}=player.skin
  const originals:T.Mesh[]=[], pieces:T.Mesh[]=[]
  const joints=[rightArm,leftArm,rightLeg,leftLeg].map(part=>{
    const joint=new T.Group()
    part.innerLayer.parent!.add(joint)
    for(const source of [part.innerLayer,part.outerLayer]){
      if(!(source instanceof T.Mesh))continue
      originals.push(source);source.visible=false
      const upper=segment(source,false), lower=segment(source,true)
      source.parent!.add(upper);joint.add(lower)
      pieces.push(upper,lower)
    }
    return joint
  })
  return {
    joints,
    pose(p:Pose){
      const angles=[p.rightElbow,p.leftElbow,p.rightKnee,p.leftKnee]
      joints.forEach((joint,index)=>joint.rotation.x=angles[index]!)
    },
    clear(){
      pieces.forEach(m=>{m.removeFromParent();m.geometry.dispose()})
      originals.forEach(m=>m.visible=true)
      joints.forEach(j=>j.removeFromParent())
    }
  }
}

type Model=typeof closet[number]
type Box=[number,number,number,number,number,number,number,number,number]
// Bend the lining and the animated print along the same eight fixed-length strips.
export function capeCurve(t:number,stride:number){
  const rows=[{y:0,z:0}]
  for(let i=0;i<8;i++){
    const angle=.14+.04*Math.sin(t*2.8-i*.39)+Math.min(.35,stride*.16)*(1-i*.035)
    rows.push({y:rows[i]!.y-2*Math.cos(angle),z:rows[i]!.z-2*Math.sin(angle)})
  }
  return rows
}
function bendCloth(geometry:T.BufferGeometry,depth:number){
  const vertex=geometry.getAttribute("position")
  const original=vertex.clone()
  geometry.boundingSphere=new T.Sphere(new T.Vector3(0,-8,0),14)
  return (rows:ReturnType<typeof capeCurve>)=>{
    for(let i=0;i<vertex.count;i++){
      const row=rows[Math.round((8-original.getY(i))/2)]!
      vertex.setXYZ(i,original.getX(i),row.y,row.z+original.getZ(i)+depth)
    }
    vertex.needsUpdate=true
    geometry.computeVertexNormals()
  }
}
export function buildLook(player:PlayerObject, redraw:()=>void) {
  const roots:T.Group[]=[], sheets:T.Texture[]=[], moves:((t:number,p:Pose)=>void)[]=[]
  let key="", rig: ReturnType<typeof articulate>|undefined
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
  function add(model:Model){
    const root=new T.Group()
    roots.push(root)
    if(model.bone==="head")player.skin.head.add(root)
    else {player.skin.body.add(root);root.position.y=6}
    const groups=new Map<number,T.BufferGeometry[]>()
    for(const [x,y,z,w,h,d,rgb,channel,pattern] of model.boxes as Box[]){
      if(model.group==="Cloaks"){
        root.position.z=-2.86
        const map=new T.TextureLoader().load(cloth(pattern),redraw)
        map.colorSpace=T.SRGBColorSpace;map.magFilter=T.NearestFilter
        map.minFilter=T.LinearFilter;map.generateMipmaps=false
        sheets.push(map)
        if(pattern>=5)map.repeat.y=1/16
        const body=new T.BoxGeometry(w,h,.60,1,8,1)
        const print=new T.PlaneGeometry(w,h,1,8).rotateY(Math.PI)
        const lining=bendCloth(body,0),outer=bendCloth(print,-.31)
        root.add(new T.Mesh(body,new T.MeshStandardMaterial({color:rgb,roughness:.86})))
        root.add(new T.Mesh(print,new T.MeshBasicMaterial({map})))
        moves.push((t,p)=>{
          if(pattern>=5)map.offset.y=(15-Math.floor(t*10)%16)/16
          const rows=capeCurve(t,Math.abs(p.leftStep-p.rightStep)+2*Math.abs(p.legX))
          lining(rows);outer(rows)
        })
        continue
      }
      const geo=new T.BoxGeometry(w,h,d)
      geo.translate(x,y,-z)
      const c=new T.Color(rgb),colors=[]
      for(let i=0;i<24;i++)colors.push(c.r,c.g,c.b)
      geo.setAttribute("color",new T.Float32BufferAttribute(colors,3))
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
      const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:.72,metalness:.08}))
      root.add(mesh)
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
      if(channel>=6)moves.push((_,p)=>mesh.position.y=-.35*(channel===6?p.hitRight:p.hitLeft))
    }
  }
  return {
    reset(){
      clear();rig?.clear();rig=undefined
    },
    mount(gear:number[],motion:Motion){
      const dancing=typeof motion==="number"
      const prop=dancing?routines[motion]?.prop:""
      const next=JSON.stringify([gear,prop,dancing])
      if(next===key)return
      clear();key=next
      if(!dancing){rig?.clear();rig=undefined}
      else rig??=articulate(player)
      for(const i of gear)if(closet[i])add(closet[i]!)
      if(prop==="drums"||prop==="keys")add(instruments[prop])
      if(prop==="drums")for(const joint of rig!.joints.slice(0,2)){
        const stick=new T.Group()
        stick.position.y=-5.35;stick.rotation.x=-.15
        const tip=new T.Mesh(new T.BoxGeometry(.34,5,.32),new T.MeshStandardMaterial({color:0xeab778}))
        tip.position.y=-1.5;stick.add(tip);joint.add(stick);roots.push(stick)
      }
    },
    pose(t:number,p:Pose){rig?.pose(p);moves.forEach(fn=>fn(t,p))}
  }
}
