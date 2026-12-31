// Adapt Morn's head-mounted kitten for a resting, stalking and jumping loop.
// Bake the same articulated loop for the desktop Locker and all Companion ports.
// Units are skin pixels, Y up, +Z facing the viewer. Each group has local
// vertices, indexed quads and a track of affine transforms (3 rows, 4 columns).
import { writeFileSync } from "node:fs"
const {cos,sin,PI,hypot,atan2,min,max,round}=Math
// Scale about the contact plane so paws stay on the player’s head.
const petScale=1.25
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
    for(let j=0;j<3;j++)[...scale(r[j],size),p[j]].forEach((x,k)=>track.writeInt16LE(round(1000*petScale*x),24*i+8*j+2*k))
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
const step=(t,start,end)=>ease((t-start)/(end-start))
const windowed=(t,a,b,c,d)=>step(t,a,b)*(1-step(t,c,d))
const alert=t=>windowed(t,.91,1.46,4.61,5.49)
const stand=t=>windowed(t,1.34,2.14,4.55,5.46)
// Keep takeoff, the catch and first contact on whole animation frames.
const start=74/fps, apex=81/fps, end=88/fps, height=1.78
const speed=2*height/(apex-start)
const reach=t=>windowed(t,2.96,apex-.045,apex+.04,end)
const close=t=>windowed(t,3.19,apex-.01,apex+.075,3.63)
const land=t=>windowed(t,apex+.02,end,end+.06,end+.28)
const look=t=>windowed(t,1,1.7,3.54,4.28)
const tuck=t=>windowed(t,start+.04,apex+.03,apex+.06,end+.045)
const push=t=>windowed(t,2.86,start+.01,start+.04,apex)
// Match the torso's velocity on either side of the free-flight parabola.
// The back legs drive the launch, then the shoulders absorb first contact.
function lift(t){
  const u=(t-start)/(end-start)
  if(t<start){
    const f=max(0,1+(t-start)*6)
    return -.62*step(t,2.38,start-1/6)+.90*ease(f)+speed/6*f*f*(f-1)
  }
  if(t<=end)return .28+4*height*u*(1-u)
  const f=min(1,(t-end)*6)
  return .28-.87*ease(f)-speed/6*f*(1-f)**2+.59*step(t,end+1/6,4.26)
    +.075*windowed(t,end+1/6,4.18,4.18,4.48)
}
// Shift the weight back before launch, then drift forward while airborne.
const travel=t=>-.24*step(t,2.4,2.92)+.52*step(t,2.92,3.80)-.28*step(t,3.86,4.54)
const hind=t=>.77*stand(t)+lift(t)+.14*windowed(t,end,end+.105,end+.14,end+.35)
function chest(t){
  const pitch=1.32-stand(t)*1.01-.26*push(t)+.21*land(t)
  const floor=hypot(1.76*cos(pitch),1.08*sin(pitch))+.01
  const y=1.13+stand(t)*1.05+lift(t)+.045*cos(phase(t)*3)
  return [[0,max(y,floor),.29+travel(t)],rot(pitch)]
}
const shoulder=(t,s)=>[s*.81,1.04+stand(t)*1.41+lift(t)+.14*reach(t)-.28*land(t),.87+travel(t)]
function wrist(t,s){
  const u=stand(t),r=reach(t)
  const spread=windowed(t,2.94,3.15,3.16,3.34)
  // Keep the front paws planted during the crouch. Sweep them out past
  // the muzzle before closing, then extend them for the landing.
  const airborne=windowed(t,2.96,start+.025,end-.095,end)
  return [s*(.78+.48*spread-.42*close(t)),
    .34+airborne*lift(t)+3.42*r,
    .87+1.88*(1-u)+.59*u+1.31*r+.54*sin(PI*r)+travel(t)*airborne]
}
// Two-link forelegs. The outward bend gives each elbow clearance.
function arm(t,s){
  const a=shoulder(t,s),c=wrist(t,s),v=diff(c,a)
  const h=Math.sqrt(max(0,1.19**2-dot(v,v)/4))
  const axis=unit(v),bend=[s*.72,-v[2],v[1]]
  const b=plus(scale(plus(a,c),.5),scale(unit(diff(bend,scale(axis,dot(axis,bend)))),h))
  b[1]=max(.42,b[1])
  return [a,b,c]
}
function segment(a,b){
  const axis=diff(a,b),y=unit(axis),z=unit(cross([1,0,0],y)),x=cross(y,z)
  return [a,[0,1,2].map(i=>[x[i],axis[i]/1.19,z[i]])]
}
function bug(t){
  // Approach from behind the ear, circle the face, then land between the paws.
  const u=step(t,.43,3.32),v=step(t,apex-.12,apex-.02)
  const path=[-3.39*cos(PI*u)+.53*sin(14*u),3.53+2.16*u+.68*sin(10*u),-.9+4.39*step(t,.62,1.99)]
  // The insect crests just ahead of the leap. It only follows the paws
  // in the last few frames, once they have almost closed.
  path[1]+=1.43*windowed(t,1.44,1.84,1.87,2.27)
  const drift=step(t,2.63,apex)
  path[0]*=1-drift
  path[1]+=drift*(5.94-path[1])
  path[2]-=.54*drift
  const hand=wrist(t,1)
  const caught=plus(scale(path,1-v),scale([0,hand[1]+.13,hand[2]+.12],v))
  const reset=step(t,3.62,5.85)
  return plus(scale(caught,1-reset),scale([-3.39,3.53,-.9],reset))
}
const open=t=>windowed(t,.83,1.18,4.96,5.51)*(1-.99*windowed(t,3.56,3.67,3.72,3.84))
function face(t){
  const [x,y,z]=bug(t),a=alert(t),f=look(t)
  const center=[.11*f*x,1.67+.69*a+1.8*stand(t)+lift(t)+.047*cos(phase(t)*3),
    1.9-.92*stand(t)-.38*reach(t)+travel(t)+.12*land(t)]
  return [center,rot(.10*(1-a)+.13*land(t)-.07*push(t)-.44*f*atan2(y-center[1],max(1.6,z-center[2])),
    .52*f*atan2(x,max(1.8,z-center[2])),.08*cos(phase(t)*2)-.13*f)]
}
part("body",t=>[[0,hind(t),travel(t)]],()=>{
  oval([0,1.19,-.69],[1.57,1.18,1.84],ink,[],16,10)
  for(const s of [-1,1])oval([s*1.18,1.03,-1.03],[.75,.91,1.14],ash,[.17,0,-s*.22])
})
part("chest",chest,()=>{
  oval([0,0,0],[1.29,1.76,1.08],coat,[],16,10)
  oval([0,.36,1.04],[.52,.34,.09],0xe7e4da,[-.12])
  for(const s of [-1,1])oval([s*.34,.43,1.01],[.27,.13,.08],0xd3d1ca,[0,.18*s,.28*s],7,4)
  tube([[.12,.25,1.05,.16],[-.04,-.22,1.06,0]],0xf4ebdd)
})
for(const s of [-1,1])part("hind "+s,t=>{
  // Toes leave last, trail the hips on ascent and fold underneath on descent.
  const u=max(0,min(1,(t-start)/(end-start+1/fps)))
  const air=4*u*(1-u),fold=tuck(t)
  return [[s*(1.21-.11*fold),.31+1.59*air+.65*fold,
    -.43-.62*stand(t)+air*(travel(t)-.46)+.78*fold],rot(.53*air-.76*fold)]
},()=>{
  oval([0,.61,-.28],[.46,.88,.52],ash)
  oval([0,0,.18],[.48,.31,.88],ink)
})
part("tail",t=>{
  const hinge=[0,.87,-1.42]
  const r=rot(-.09*stand(t)-.25*reach(t-.09)+.13*land(t-.07),
    .11*sin(phase(t)*3)+.29*reach(t-.08)-.12*land(t))
  return [plus(diff(hinge,apply(r,hinge)),[0,hind(t),travel(t)]),r]
},()=>{
  tube([[0,.87,-1.42,.25],[-.5,.85,-2.03,.31],[-1.5,.63,-2.29,.33],[-2.15,.42,-1.71,.34],
    [-2.43,.36,-.6,.34],[-2.38,.35,.5,.33],[-2.06,.34,1.46,.31],[-1.83,.37,2.10,.26],[-1.62,.5,2.54,.19],[-1.34,.55,2.72,0]],ink,10)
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
  part(s<0?"left eye":"right eye",t=>{
    const [p,r]=face(t)
    return [plus(p,apply(r,[s*.72,.075,1.215])),r,open(t)]
  },()=>{
    const angle=[0,.32*s,.13*s]
    oval([0,0,0],[.446,.402,.177],jet,angle,14,8)
    oval([s*.026,0,.043],[.376,.336,.184],0x42e389,angle,14,8)
    oval([s*.055,0,.127],[.156,.317,.135],0x070914,angle,12,7)
    oval([s*.06-.072,.13,.248],[.071,.073,.036],0xffffff,[],7,5)
    oval([s*.06+.078,-.145,.235],[.026,.029,.024],0xd7f4ff,[],6,4)
  })
  part("upper "+s,t=>{
    const [a,b]=arm(t,s)
    return segment(a,b)
  },()=>oval([0,-.58,0],[.426,.94,.48],coat))
  part("paw "+s,t=>{
    const [,b,c]=arm(t,s)
    return segment(b,c)
  },()=>{
    oval([0,-.54,0],[.329,.758,.35],ash)
    oval([0,-1.186,.109],[.399,.277,.449],ink)
    for(let j=-1;j<=1;j++)oval([j*.21,-1.225,.32],[.161,.206,.191],ash,[],8,5)
  })
  part("lid "+s,t=>{
    const [p,r]=face(t)
    return [plus(p,apply(r,[s*.72,.075,1.291])),r,1-open(t)]
  },()=>tube([[-.43,.03,0,.012],[0,-.046,.12,.059],[.43,.03,0,.012]],0x080911,6))
}
// A single beetle with articulated wings. Only the lantern emits light.
function insect(t,side=0,light=false){
  const flap=side*(.57+.76*sin(phase(t)*31))*(1-close(t))
  const size=windowed(t,.51,.93,3.39,3.55)
  const a=phase(t),r=rot(.16*cos(7*a),.37*sin(5*a),-.24*cos(4*a)+flap)
  return [bug(t),r,size*(light?1+.13*sin(a*17):1)]
}
part("firefly",t=>insect(t),()=>{
  oval([0,.01,0],[.184,.267,.153],0x443027)
  oval([0,.15,.02],[.202,.122,.18],0xff9951)
  oval([0,.29,.04],[.156,.134,.141],0x272337)
  for(const s of [-1,1]){
    oval([s*.105,.317,.143],[.041,.061,.04],0x0f121e,[],6,4)
    tube([[s*.07,.36,.05,.018],[s*.14,.49,.06,.014],[s*.23,.55,.12,.011]],0x312334,5)
    for(const h of [-.11,0,.11])tube([[s*.102,h,.01,.024],[s*.26,h*1.5,.02,.017],
      [s*.321,h*1.85-.056,.11,.01]],0x493527,5)
  }
})
part("lantern",t=>insect(t,0,true),()=>{
  oval([0,-.252,0],[.171,.245,.156],0xffeb4f)
  oval([0,-.345,.013],[.155,.172,.143],0xe5ff7e)
},true)
for(const s of [-1,1])part("wing "+s,t=>insect(t,s),()=>{
  oval([s*.416,.065,-.015],[.49,.162,.043],0xb4edea,[.14,0,s*.14],12,6)
  tube([[s*.12,.06,.032,.022],[s*.52,.12,.037,.017],[s*.873,.131,.02,.009]],0x5da6b2,5)
  oval([s*.54,.174,.005],[.23,.035,.021],0xf7fffa,[0,0,s*.056],8,4)
})
writeFileSync(new URL("../companion/firefly-cat.json",import.meta.url),JSON.stringify({fps,parts})+"\n")
