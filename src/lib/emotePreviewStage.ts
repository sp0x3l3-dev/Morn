import * as T from "three"
import { PlayerObject } from "skinview3d"
import { sampleEmote, type EmoteClip } from "./emotePreview"

// All geometry is original Morn voxel art; the guest texture needs no account,
// network request, saved skin, or Minecraft installation.
function guestTexture(){
  const canvas=document.createElement("canvas")
  canvas.width=canvas.height=64
  const g=canvas.getContext("2d")!
  const fill=(color:string,x:number,y:number,w:number,h:number)=>{g.fillStyle=color;g.fillRect(x,y,w,h)}
  fill("#b58c78",0,0,32,16)
  fill("#392b42",0,0,32,3);fill("#392b42",0,8,32,2)
  fill("#30243c",9,11,2,1);fill("#30243c",13,11,2,1)
  fill("#e8c7ad",11,12,2,2);fill("#8e625f",11,14,2,1)
  fill("#244d58",16,16,24,16);fill("#397b7e",20,20,8,12)
  fill("#e5b5cc",23,20,2,12);fill("#f3d7a5",24,21,1,2)
  for(const [x,y] of [[40,16],[32,48]]){
    fill("#28616b",x!,y!,16,16);fill("#397b7e",x!,y!+4,16,8)
    fill("#b58c78",x!,y!+13,16,3)
  }
  for(const [x,y] of [[0,16],[16,48]]){
    fill("#3c3856",x!,y!,16,16);fill("#81749e",x!,y!+13,16,3)
  }
  const texture=new T.CanvasTexture(canvas)
  texture.colorSpace=T.SRGBColorSpace;texture.magFilter=T.NearestFilter
  texture.minFilter=T.NearestFilter;texture.generateMipmaps=false
  return texture
}
type Box=[number,number,number,number,number,number,number]
const props:Record<string,Box[]>={
  WAND:[[-.45,-1,-.45,.9,9,.9,0x70459b],[-1.7,7,-1.7,3.4,1.2,3.4,0xffb8ea],[-.6,5.9,-.6,1.2,3.4,1.2,0xe5e6ff]],
  LANTERN:[[-1.7,-3,-1.7,3.4,4,3.4,0x544162],[-1.25,-2.65,-1.8,2.5,3.1,.2,0xffcf85],[-1.8,-2.65,-1.25,.2,3.1,2.5,0xffe6a0],[-.35,1,-.35,.7,2,.7,0xb8a7ca]],
  MARACA:[[-.45,-2,-.45,.9,6,.9,0x8b532d],[-1.8,3,-1.8,3.6,4,3.6,0xff855e],[-1.9,4.5,-1.9,3.8,1,3.8,0xffe29d]],
  BOOK:[[-2.6,-.4,-1.5,5.2,.65,3.5,0x614267],[-2.3,.26,-1.35,4.6,.65,3.2,0xf3e0b4],[-.15,.85,-1.35,.3,.18,3.2,0xb6a283]],
  MUG:[[-1.4,-1.2,-1.4,2.8,3.1,2.8,0x55bcae],[-1.08,1.92,-1.08,2.16,.14,2.16,0x92623f],[1.4,-.5,-.35,.8,1.9,.7,0x377973],[1.8,-.1,-.3,.62,1.1,.6,0x244c4b]],
  MIC:[[-.42,-2,-.42,.84,5,.84,0x363344],[-1.05,3,-1.05,2.1,2.1,2.1,0xbab8db],[-1.15,3.65,-1.15,2.3,.35,2.3,0xe9b2e7]],
  DRUM:[[-2.3,-1.8,-2.3,4.6,3.3,4.6,0x9b5262],[-2.55,1.5,-2.55,5.1,.52,5.1,0xffe6b0],[-2.5,-2.1,-2.5,5,.4,5,0xdeb16f]],
  BUBBLE:[[-.34,-2,-.34,.68,5,.68,0x66c2df],[-1.8,3,-.35,.48,3.2,.7,0xde8bdb],[1.32,3,-.35,.48,3.2,.7,0xde8bdb],[-1.8,3,-.35,3.6,.48,.7,0x9de3ff],[-1.8,5.72,-.35,3.6,.48,.7,0x9de3ff]],
  FLAG:[[-.28,-2,-.28,.56,10,.56,0xbfa56b],...Array.from({length:5},(_,j)=>[.3+j,3.6,0,1.12,4.3,.35,j%2===0?0x6677b8:0x80d9c7] as Box)],
  CRYSTAL:[[-.45,-1,-.45,.9,3.2,.9,0x4c4c86],...Array.from({length:5},(_,j)=>{const size=2.7-.42*j;return [-size/2,2.2+j*.8,-size/2,size,.85,size,j%2===0?0x84f5e2:0xbaaaff] as Box}),[-.25,6.5,-.25,.5,.6,.5,0xe6ffff]]
}
const palettes:Record<string,number[]>={
  SNOW:[0xe9ffff,0x9ddcff,0xdceaff,0xffffff],
  FIREFLY:[0xffe39a,0xa5e3a0,0xfff7c2,0xd0d87a],
  RIBBON:[0x79e4d9,0x99a6ff,0xffa4cb,0xcaf4fc],
  HALO:[0xffce63,0xfff4b0,0xff8b56,0xffffff],
  GALAXY:[0x9781ff,0x72dff5,0xf77edb,0xe5d9ff]
}
export function createEmotePreview(canvas:HTMLCanvasElement,clip:EmoteClip,finished:()=>void){
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true})
  renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1))
  const scene=new T.Scene()
  const camera=new T.PerspectiveCamera(32,1,.1,200)
  camera.position.set(0,10,84);camera.lookAt(0,0,0)
  scene.add(new T.HemisphereLight(0xfff1f9,0x766581,2.1))
  const key=new T.DirectionalLight(0xfff4db,2.3);key.position.set(15,25,35);scene.add(key)
  const rim=new T.DirectionalLight(0xef7cb5,1.4);rim.position.set(-15,10,-20);scene.add(rim)
  const floor=new T.Mesh(new T.CylinderGeometry(14,13.7,.8,64),new T.MeshStandardMaterial({color:0x43344e,roughness:.65}))
  floor.position.y=-16.45;scene.add(floor)
  const ring=new T.Mesh(new T.RingGeometry(12.7,13,64),new T.MeshBasicMaterial({color:0xef88ba}))
  ring.rotation.x=-Math.PI/2;ring.position.y=-16;scene.add(ring)
  const player=new PlayerObject(),texture=guestTexture()
  player.skin.map=texture;player.skin.modelType="default";player.backEquipment=null
  player.skin.setOuterLayerVisible(false);scene.add(player)
  const prop=new T.Group()
  prop.position.set(0,-10,2);player.skin.rightArm.add(prop)
  for(const [x,y,z,w,h,d,color] of props[clip.prop]??[]){
    const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color,roughness:.72}))
    mesh.position.set(x+w/2,y+h/2,-z-d/2);prop.add(mesh)
  }
  const effects=new T.Group();effects.position.y=6;player.skin.body.add(effects)
  const count=clip.effect==="NONE"?0:["CONFETTI","GALAXY"].includes(clip.effect)?24:["RIBBON","HALO","SNOW"].includes(clip.effect)?20:12
  const palette=palettes[clip.effect]??[0xff83bd,0xa595ff,0x80f6dc,0xffd071]
  const effectGeo=new T.BoxGeometry(1,1,1)
  const particles=Array.from({length:count},(_,i)=>{
    const mesh=new T.Mesh(effectGeo,new T.MeshBasicMaterial({color:palette[i%palette.length]!}))
    effects.add(mesh);return mesh
  })
  let playing=false,clock=0,previous=0,frame=0,dead=false,yaw=-.3
  function draw(){
    const {angles:p,weight,t}=sampleEmote(clip,clock)
    const {head,body,rightArm,leftArm,rightLeg,leftLeg}=player.skin
    player.rotation.y=yaw
    head.rotation.set(p[0]!,-p[1]!,0)
    body.rotation.set(p[2]!,0,-p[3]!)
    rightArm.rotation.set(p[4]!,0,-p[5]!)
    leftArm.rotation.set(p[6]!,0,-p[7]!)
    rightLeg.rotation.set(p[8]!,0,-p[9]!)
    leftLeg.rotation.set(p[10]!,0,-p[11]!)
    prop.scale.setScalar(weight);prop.visible=weight>.02
    if(clip.prop==="FLAG")prop.children.slice(1).forEach((part,j)=>part.position.z=-.175-Math.sin(t*.22+j*.7)*.45)
    effects.visible=weight>.02
    for(let i=0;i<particles.length;i++){
      const phase=(t*.05+i/count)%1
      let angle=2*Math.PI*i/count+t*.045,radius=10+phase*7,y=6+phase*15
      if(clip.effect==="CONFETTI")y=20-phase*27
      if(clip.effect==="BEAT"){radius=9+phase*13;y=-13+phase*4}
      if(clip.effect==="SPARK"){radius=8+phase*5;y=8+phase*11}
      if(clip.effect==="SNOW"){radius=7+(i%5)*2;y=25-phase*34;angle+=Math.sin(t*.06+i)*.25}
      if(clip.effect==="FIREFLY"){radius=9+Math.sin(t*.07+i)*3;y=5+Math.sin(t*.05+i*1.4)*9;angle+=Math.sin(t*.03+i)*.4}
      if(clip.effect==="RIBBON"){radius=10+Math.sin(angle*2+t*.07)*3;y=8+Math.sin(angle*2+t*.06)*9}
      if(clip.effect==="HALO"){radius=5+phase*16;y=-10+phase*28}
      if(clip.effect==="GALAXY"){radius=7+(i%3)*4;y=7+Math.sin(angle*2+i%3)*8;angle+=i%3*.7}
      const mesh=particles[i]!
      mesh.position.set(Math.cos(angle)*radius,y,-Math.sin(angle)*radius)
      mesh.scale.setScalar((Math.sin(Math.PI*phase)*.9+.15)*weight)
    }
    renderer.render(scene,camera)
  }
  function tick(now:number){
    frame=0
    if(dead||!playing)return
    const delta=previous?Math.min(.05,(now-previous)/1000):0
    previous=now;clock+=delta
    if(!clip.loop && clock>=clip.duration/20){clock=clip.duration/20;playing=false;draw();finished();return}
    draw();frame=requestAnimationFrame(tick)
  }
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h)return
    camera.aspect=w/h;camera.zoom=Math.min(1,camera.aspect/.8)
    camera.updateProjectionMatrix();renderer.setSize(w,h,false);draw()
  }
  const observer=new ResizeObserver(resize);observer.observe(canvas)
  resize()
  return{
    play(value:boolean){
      if(dead)return
      playing=value;previous=0
      if(!clip.loop&&clock>=clip.duration/20&&value)clock=0
      if(frame)cancelAnimationFrame(frame);frame=0
      if(value)frame=requestAnimationFrame(tick);else draw()
    },
    replay(){clock=0;previous=0;draw()},
    rotate(delta:number){yaw+=delta;draw()},
    dispose(){
      dead=true;if(frame)cancelAnimationFrame(frame);observer.disconnect();texture.dispose()
      const materials=new Set<T.Material>(),geometry=new Set<T.BufferGeometry>()
      scene.traverse(obj=>{if(obj instanceof T.Mesh){geometry.add(obj.geometry);for(const m of [obj.material].flat())materials.add(m)}})
      geometry.add(effectGeo);geometry.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());renderer.dispose()
    }
  }
}
