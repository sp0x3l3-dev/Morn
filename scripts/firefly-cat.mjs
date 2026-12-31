// Adapt Morn's head-mounted kitten from locker.mjs for an upright seated pose.
// Bake the same articulated loop for the desktop Locker and all Companion ports.
// Units are skin pixels, Y up, +Z facing the viewer. Each group has local
// vertices, indexed quads and a track of affine transforms (3 rows, 4 columns).
import { writeFileSync } from "node:fs"
const {cos,sin,PI,hypot,exp,atan2,min,max,round}=Math
const fps=24, duration=6, total=fps*duration, parts=[]
const plus=(a,b)=>a.map((x,i)=>x+b[i])
const diff=(a,b)=>a.map((x,i)=>x-b[i])
const scale=(a,k)=>a.map(x=>x*k)
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0)
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
const unit=a=>scale(a,1/(hypot(...a)||1))
const apply=(r,v)=>r.map(row=>dot(row,v))
const rot=(x=0,y=0,z=0)=>{
  const a=sin(x),b=cos(x),c=sin(y),d=cos(y),e=sin(z),f=cos(z)
  return [[d*f+c*a*e,c*a*f-d*e,c*b],[b*e,b*f,-a],[d*a*e-c*f,d*a*f+c*e,d*b]]
}
const rgb=n=>[n>>16,n>>8&255,n&255]
const ash=0x202332, ink=0x171925, coat=0x1b1e29, jet=0x10111b
let vertices,quads
function vertex(p,n,color) {
  const id=vertices.length
  vertices.push([p,unit(n),rgb(color)])
  return id
}
function part(name,pose,build,light=false){
  vertices=[];quads=[]
  build()
  const data=Buffer.alloc(vertices.length*12)
  vertices.forEach(([p,n,c],i)=>p.forEach((x,k)=>{
    data.writeInt16LE(round(x*2048),i*12+2*k)
    data.writeInt8(round(n[k]*127),i*12+6+k)
    data.writeUInt8(c[k],i*12+9+k)
  }))
  const faces=Buffer.alloc(quads.length*2)
  quads.forEach((v,i)=>faces.writeUInt16LE(v,2*i))
  const track=Buffer.alloc(total*24)
  for(let i=0;i<total;i++){
    const [p,r=rot(),size=1]=pose(i/fps)
    for(let j=0;j<3;j++)[...scale(r[j],size),p[j]].forEach((x,k)=>track.writeInt16LE(round(1000*x),24*i+8*j+2*k))
  }
  const pack=b=>b.toString("base64")
  parts.push({name,light,data:pack(data),faces:pack(faces),track:pack(track)})
}
function grid(w,h,sample){
  const start=vertices.length
  for(let j=0;j<=h;j++)for(let i=0;i<w;i++)sample(i*2*PI/w,j/h)
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const a=start+j*w+i,b=start+j*w+(i+1)%w
    quads.push(a,a+w,b+w,b)
  }
}
function oval(center,radius,color,angles=[],w=10,h=6){
  const r=rot(...angles)
  grid(w,h,(a,v)=>{
    const b=(v-.5)*PI,u=[cos(a)*cos(b),sin(b),sin(a)*cos(b)]
    vertex(plus(center,apply(r,u.map((x,i)=>x*radius[i]))),apply(r,u.map((x,i)=>x/radius[i])),color)
  })
}
// Tapered, gently curved tufts, whiskers and tail.
function tube(points,color,sides=7){
  grid(sides,points.length-1,(a,v)=>{
    const i=round(v*(points.length-1)),p=points[i]
    const t=unit(diff(points[min(i+1,points.length-1)].slice(0,3),points[max(0,i-1)].slice(0,3)))
    const x=unit(cross(t,Math.abs(t[2])>.97?[0,1,0]:[0,0,1])),z=cross(x,t)
    const n=plus(scale(x,cos(a)),scale(z,sin(a)))
    vertex(plus(p.slice(0,3),scale(n,p[3])),n,color)
  })
}
function ear(s){
  const a=[s*.48,.79,.52],b=[s*1.67,.32,.16],c=[s*1.69,2.01,-.18],d=[s*1.04,.63,-.91]
  function facet(p,q,r,color){
    if(s<0)[p,q]=[q,p]
    const n=cross(diff(q,p),diff(r,p)),i=vertex(p,n,color),j=vertex(q,n,color),k=vertex(r,n,color)
    quads.push(i,j,k,k)
  }
  facet(a,b,c,ash);facet(b,d,c,ink);facet(d,a,c,coat)
  const inner=(u,v)=>plus(plus(plus(a,scale(diff(b,a),u)),scale(diff(c,a),v)),[0,0,.02])
  facet(inner(.12,.10),inner(.73,.12),inner(.09,.73),0x764e59)
  facet(inner(.21,.14),inner(.63,.15),inner(.15,.56),0x4b3242)
}
const phase=t=>2*PI*t/duration
const ease=x=>{x=max(0,min(1,x));return x*x*(3-2*x)}
const reach=t=>ease((t-1.52)/.52)*(1-ease((t-2.22)/.60))
const swoop=t=>exp(-(((t-2.1)/.32)**2))
function bug(t){
  const a=phase(t),f=swoop(t)
  return [3.45*sin(a-.32)-1.35*f,4.62+.88*cos(a*2)+.24*sin(a*5)-.30*f,3.42+.6*sin(3*a+.6)]
}
function face(t){
  const [x,y,z]=bug(t)
  return [[.10*sin(phase(t)),4.18+.06*cos(2*phase(t))+.13*reach(t),1.05],
    rot(-.48*atan2(y-4.2,z-1.05),.54*atan2(x,z-1.05),-.085*sin(2*phase(t)))]
}
part("body",t=>[[0,0,0]],()=>{
  oval([0,1.48,-.52],[1.6,1.46,1.94],ink,[],16,10)
  oval([0,2.18,.35],[1.32,1.84,1.19],coat,[.31],16,10)
  for(const s of [-1,1]){
    oval([s*1.25,1.01,-.54],[.73,1.01,1.21],ash,[.14,0,-s*.18])
    oval([s*1.31,.26,.36],[.49,.265,1.08],ink)
  }
  oval([0,2.58,1.53],[.49,.29,.09],0xe7e4da,[-.12])
  for(const s of [-1,1])oval([s*.35,2.63,1.49],[.27,.13,.08],0xd3d1ca,[0,.18*s,.28*s],7,4)
  tube([[.12,2.48,1.54,.16],[-.04,2.15,1.48,0]],0xf4ebdd)
})
part("tail",t=>[[0,0,0],rot(0,.09*sin(phase(t)*2),0)],()=>{
  tube([[0,.87,-1.42,.25],[-.5,.85,-2.03,.31],[-1.5,.63,-2.29,.33],[-2.15,.42,-1.71,.34],
    [-2.43,.36,-.6,.34],[-2.38,.35,.5,.33],[-2.06,.34,1.46,.31],[-1.47,.38,2.03,.26],[-.92,.55,2.39,.2],[-.63,.65,2.5,0]],ink,10)
})
part("head",face,()=>{
  oval([0,0,0],[1.72,1.39,1.39],coat,[],20,12)
  for(const s of [-1,1]){
    ear(s)
    oval([s*.92,-.42,.54],[.66,.64,.67],coat)
    oval([s*.31,-.61,1.19],[.46,.31,.31],0x292b37)
    for(let j=0;j<3;j++)tube([[s*.44,-.6-j*.07,1.39,.024],[s*1.14,-.53-j*.15,1.48,.016],
      [s*(2.05-.12*j),-.34-j*.32,1.39,0]],0xbcbac0,4)
  }
  oval([0,-.85,1.01],[.46,.24,.32],ash)
  oval([0,-.17,1.26],[.27,.47,.17],ash,[-.35])
  oval([0,-.436,1.535],[.22,.135,.09],jet)
  oval([-.04,-.39,1.604],[.095,.026,.022],0x726774,[],6,4)
})
for(const s of [-1,1]){
  part(s<0?"amber eye":"green eye",t=>{
    const [p,r]=face(t)
    const blink=max(0,1-Math.abs(t-3.63)/.13,1-Math.abs(t-5.25)/.11)
    return [plus(p,apply(r,[s*.72,.075,1.215])),r,1-.96*blink]
  },()=>{
    const angle=[0,.32*s,.13*s]
    oval([0,0,0],[.446,.402,.177],jet,angle,14,8)
    oval([s*.026,0,.043],[.376,.336,.184],s<0?0xf8bb5e:0xc4d87d,angle,14,8)
    oval([s*.055,0,.127],[.156,.317,.135],0x070914,angle,12,7)
    oval([s*.06-.072,.13,.248],[.071,.073,.036],0xffffff,[],7,5)
    oval([s*.06+.078,-.145,.235],[.026,.029,.024],0xd7f4ff,[],6,4)
  })
  const shoulder=[s*.77,2.65,.99]
  const swing=t=>s<0?0:reach(t)*(1.14+.71*swoop(t))
  // The upper arm lifts first. The elbow unfolds towards the passing insect.
  const upper=t=>rot(-(.06+swing(t)),0,s*.09+reach(t)*(s>0?.23:0))
  const elbow=t=>plus(shoulder,apply(upper(t),[0,-1.17,0]))
  part("upper "+s,t=>[shoulder,upper(t)],()=>oval([0,-.55,0],[.421,.96,.483],coat))
  part("paw "+s,t=>[elbow(t),rot(-(.235+swing(t)*1.09),0,s*.025+reach(t)*(s>0?.18:0))],()=>{
    oval([0,-.54,0],[.329,.758,.35],ash)
    oval([0,-1.186,.109],[.399,.277,.494],ink)
    for(let j=-1;j<=1;j++)oval([j*.21,-1.196,.426],[.161,.206,.209],ash,[],8,5)
  })
}
for(let i=0;i<2;i++){
  part("firefly "+i,t=>{
    const a=phase(t),p=i?[-3.1+.83*sin(a*2),4.7+.84*cos(a*3),.6+2.3*cos(a)]:bug(t)
    return [p,rot(.1,sin(a*3),.3*cos(a*6)),.89+.20*sin(a*5+i*2)]
  },()=>{
    oval([0,0,0],[.109,.141,.106],0xfffc83,[],8,5)
    for(const s of [-1,1])oval([s*.107,.085,0],[.105,.046,.055],0xd5ffb0,[0,0,s*.6],6,4)
  },true)
}
writeFileSync(new URL("../companion/firefly-cat.json",import.meta.url),JSON.stringify({fps,parts})+"\n")
