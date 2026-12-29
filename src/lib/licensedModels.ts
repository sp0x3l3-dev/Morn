// Shared artist-authored triangle meshes, baked from CC0 glTF assets.
import * as T from "three"
import itemData from "../../companion/licensed-items.json"
import armor from "../../companion/licensed/armor.json"
import backpack from "../../companion/licensed/backpack.json"
import circlet from "../../companion/licensed/circlet.json"
import crown from "../../companion/licensed/crown.json"
import crystal from "../../companion/licensed/crystal.json"
import fieldpack from "../../companion/licensed/fieldpack.json"
import fox from "../../companion/licensed/fox.json"
import goldfish from "../../companion/licensed/goldfish.json"
import ray from "../../companion/licensed/ray.json"
import robot from "../../companion/licensed/robot.json"
const meshes={armor,backpack,circlet,crown,crystal,fieldpack,fox,goldfish,ray,robot}
export type LicensedItem={key:keyof typeof meshes;center:number[];scale:number[];tint:number;blend:number;motion:string;flip:boolean;thumb:string}
export const licensedItems=itemData as unknown as Record<number,LicensedItem>
const buffers=new Map<string,DataView>()
function data(key:keyof typeof meshes){
  let buffer=buffers.get(key)
  if(!buffer){
    const bytes=Uint8Array.from(atob(meshes[key].data),s=>s.charCodeAt(0))
    if(bytes.byteLength%36!==0)throw new Error("Invalid licensed mesh")
    buffer=new DataView(bytes.buffer)
    buffers.set(key,buffer)
  }
  return buffer
}
export function licensedGeometry(item:LicensedItem,scale=item.scale,tint=item.tint){
  const b=data(item.key), count=b.byteLength/12
  const p=new Float32Array(count*3),n=new Float32Array(count*3),c=new Float32Array(count*3)
  const color=new T.Color()
  const tone=[(tint>>16)&255,(tint>>8)&255,tint&255]
  const flip=item.flip?-1:1
  for(let j=0;j<count;j++){
    const i=j*12,k=j*3
    p[k]=b.getInt16(i)/32760*scale[0]!*flip
    p[k+1]=b.getInt16(i+2)/32760*scale[1]!
    p[k+2]=-b.getInt16(i+4)/32760*scale[2]!*flip
    const nx=b.getInt8(i+6)/scale[0]!*flip,ny=b.getInt8(i+7)/scale[1]!,nz=-b.getInt8(i+8)/scale[2]!*flip
    const len=Math.hypot(nx,ny,nz)||1
    n[k]=nx/len;n[k+1]=ny/len;n[k+2]=nz/len
    const rgb=[b.getUint8(i+9),b.getUint8(i+10),b.getUint8(i+11)]
    const l=.32+.68*(rgb[0]!+rgb[1]!+rgb[2]!)/765
    for(let a=0;a<3;a++)rgb[a]=rgb[a]!*(1-item.blend)+tone[a]!*l*item.blend
    color.setRGB(rgb[0]!/255,rgb[1]!/255,rgb[2]!/255,T.SRGBColorSpace)
    c[k]=color.r;c[k+1]=color.g;c[k+2]=color.b
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute("position",new T.BufferAttribute(p,3))
  geo.setAttribute("normal",new T.BufferAttribute(n,3))
  geo.setAttribute("color",new T.BufferAttribute(c,3))
  geo.computeBoundingSphere()
  return geo
}
