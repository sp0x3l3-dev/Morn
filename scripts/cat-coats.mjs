// Repaint the shared rig for a regular pet. Existing IDs and thumbnails are managed
// by the live catalog. Example: node scripts/cat-coats.mjs ginger > ginger.json
import {readFileSync} from "node:fs"
const source=JSON.parse(readFileSync(new URL("../companion/firefly-cat.json",import.meta.url)))
const {sin,cos,abs,hypot}=Math
const coats={
  ginger:[0xffaf57,0xcc6024,0xf18537,0x8cd88f],
  snow:[0xfdfbf4,0xd4d7e6,0xedeff7,0x56c1fd],
  seal:[0x755347,0x453339,0xffe1b7,0x54c9ff],
  calico:[0xfff5e4,0xe3d5c7,0xfff6e5,0xaccd59],
}
function tint(key,part,rgb,x,y,z){
 const [ash,ink,coat,iris]=coats[key], head=part==='head',body=part==='body',tail=part==='tail'
 const paw=part.startsWith("paw"),s=part.endsWith("-1")?-1:1
 if(part.endsWith("eye"))return rgb===0xf8bb5e||rgb===0xc4d87d?iris:rgb
 if(part.startsWith('wing')||part==='firefly'||part==='lantern')return rgb
 const dark=key==='seal'
 if(rgb===0x10111b)return dark?0x332430:0xdb787a
 if(rgb===0x726774)return dark?0xb27a71:0xffc2b9
 if(rgb===0x764e59)return dark?0xc2706c:0xffada5
 if(rgb===0x4b3242)return dark?0x84434a:0xec7584
 if(rgb===0x292b37)return dark?0xa77b69:0xfff6e6
 let base=({0x202332:ash,0x171925:ink,0x1b1e29:coat})[rgb]
 if(!base)return rgb
 if(key==="snow")return base
 if(dark){
   if(tail||part.startsWith('hind'))return ink
   if(head){
     if(y>1 || (abs(x)>1.25&&y>.45))return ink
     if(z>0 && hypot(x*.76,y+.26)<1.04+.16*cos(4*x))return 0x5c3d39
     if(z>0 && y<.75)return 0x9c7155
     return 0xe1bc8e
   }
   if(paw)return y<-.6?ink:0xb58d74
   if(body)return y<.53?0x66453f:z<-.9?0xd6ae83:0xf7dab0
   return 0xf3cda5
 }
 if(key==='ginger'){
   if(part.startsWith('hind'))return y<.20?0xffefdc:coat
   if(paw)return y<-.77?0xffefdc:y<-.36?0xaa481c:ash
   if(tail)return (z>2.06?0xfff3da:cos(3.7*z)>.45?0x99380f:coat)
   if(head){
     if(y<-.81|| (z>1.03 && abs(x)<.26 && y<.36))return 0xffe8cb
     if((y>.40&&z>0&&cos(x*8.4)>0.13)||(abs(x)>1.13&&cos(10*y-1.8*z)>.28))return 0x9c3c0f
   }
   if(part==='chest' && z>.73 && abs(x)<.9)return 0xfff1d9
   if(body&&z<.9&&cos(z*6.4+1.4*y)>.25)return 0x9e4013
   return base
 }
 const orange=0xeb8034,brown=0x413944
 if(head){
   if(x<-.26-.29*y && y>-.69+.19*cos(x*3))return orange
   if(x>.32-.25*y && y>-.27+.26*sin(x*4))return brown
   if(x>1.14&&y<-.35)return orange
 }
 if(tail)return z>1.45?ash:z>.3?orange:brown
 if(body){
   if(hypot((x+1.05)*.89,y-1.16)<.93)return brown
   if(hypot(x-1.23,y-1.79)<.91 || z<-.92)return orange
   if(y>2.8&&z<.45)return brown
 }
 if(part.startsWith('upper'))return s<0?orange:brown
 if(paw && s>0 && y>-.75)return orange
 return base
}
function paint(key){
 const model=structuredClone(source)
 for(const part of model.parts){
   const buf=Buffer.from(part.data,'base64')
   for(let i=0;i<buf.length;i+=12){
     const pos=[0,2,4].map(k=>buf.readInt16LE(i+k)/2048)
     buf.writeUIntBE(tint(key,part.name,buf.readUIntBE(i+9,3),...pos),i+9,3)
   }
   if(part.name==='amber eye')part.name='left eye'
   if(part.name==='green eye')part.name='right eye'
   part.data=buf.toString("base64")
 }
 return model
}

const key=process.argv[2]
if(!Object.hasOwn(coats,key))throw Error("Choose ginger, snow, seal or calico")
process.stdout.write(JSON.stringify(paint(key))+"\n")
