// Centres in Minecraft pixels relative to the indicated player bone.
// Each cuboid has a material, an animation channel, and an optional print.
import {writeFileSync} from 'node:fs'
const items=[]
function piece(name,group,slot,bone) {
  const boxes=[]
  items.push({name,group,slot,bone,boxes})
  return (x,y,z,w,h,d,color,channel=0,print=-1)=>boxes.push([x,y,z,w,h,d,color,channel,print].map(n=>Math.round(n*100)/100))
}
const names=["Black & pink","Black & white","Pink & black","Pink & white","White & pink","Blue forest","Moonlit peaks","Violet sky","2021 Fireworks","2021 Loading","2022 Fireworks","2022 Gold Clock","2022 Loading","2022 Happy New Year","2021 City","2021 Party"]
const ground=[0x09070d,0x09070d,0xf000a6,0xbe0086,0xe1e0e0,0x182863,0x0b4942,0x1b0c3e,0x090719,0x0b0907,0x0d224c,0x070707,0x08080e,0x080912,0x090719,0x090719]
for(let i=0;i<14;i++){
  piece(names[i]+" cloak","Cloaks","back","body")(0,-8,2.71,10,16,.36,ground[i],1,i)
}
for(const mask of [false,true])for(const i of [0,1,2,3,4,14,15,5]){
  const b=piece(names[i]+(mask?" mask":" bandanna"),"Headwear",mask?"mask":"band","head")
  const y=mask?1.24:5.84, c=ground[i]
  b(0,y,-4.58,mask?7.3:9.18,2.13,.38,c)
  b(0,y,-4.8,i>=5?7.33:2.15,2.1,.1,c,0,i)
  for(const s of [-1,1]){
    if(mask){
      b(s*3.91,y,-4.35,.88,.29,.29,0x1a171f)
      for(let j=0;j<9;j++)b(s*4.47,y+j*.19,-4.21+j*.58,.21,.31,.74,0x17151a)
    }else{
      b(s*4.46,y,0,.38,2.13,9.1,c)
      b(s*4.48,y+.91,0,.39,.22,9.15,i===4?0xffffff:i===2||i===3?0xee3abc:0x26232e)
      b(.63*s,y-.89,5.1,1.05,2.31,.82,c)
    }
  }
  if(!mask)b(0,y,4.53,9,2.1,.43,c)
}
{
  const b=piece("Jetpack","Bodywear","back","body")
  b(0,-5,3.61,6,8.6,3,0x434653)
  for(const s of [-1,1]){
    b(s*3.52,-5,3.81,1.74,8.6,2.79,0x686b75)
    for(const y of [-8,-6,-3,-1])b(s*3.52,y,3.81,2.02,.5,3.04,0xb0b5bf)
    b(s*3.52,-9.65,3.91,1.53,1.3,2.1,0x272937)
    b(s*3.52,-10.77,3.91,1.15,1,1.13,0xfe9956,3)
    b(s*3.52,-10.42,3.91,.68,1.4,.72,0xffecb8,3)
  }
  b(0,-4.9,5.29,5.41,6.68,.5,0x98949d)
  b(0,-4.9,5.6,4.72,5.78,.21,0x24232f,0,0)
}
{
 const b=piece("Pink backpack","Bodywear","back","body")
 b(0,-5.44,4,7.88,9,3.5,0xb90986)
 b(0,-2.64,5.84,7.45,2,.44,0xed0bb2)
 b(0,-7.68,6.13,6.51,3,1.15,0xd80099)
 b(0,-6.51,6.76,6.5,.27,.22,0x620046)
 b(0,-3.8,6.17,2.12,2.5,.16,0xd40092,0,3)
 for(const s of [-1,1]){
  b(3*s,-.14,0,1,.88,5.2,0xbc0782);b(3*s,-4,-2.37,1,8,.59,0x9d076f)
  b(3*s,-4.2,-2.73,1.14,.81,.28,0x4d354c)
 }
}
{
 const b=piece("Crimson wings","Wings","wings","body")
 // Each wing rotates as one assembly around the shoulder, including its webbing.
 for(const s of [-1,1]){
  const wing=(x,y,z,w,h,d,c)=>b(s*x,y,z,w,h,d,c,s*2)
  const edge=[-2,-1,0,2,4,5,6,7,8,8,7,5,3,1,-1,-4,-7,-10,-13]
  const tail=[-3,-3,-4,-5,-7,-10,-12,-13,-9,-7,-6,-7,-9,-11,-14,-16,-18,-18,-17]
  for(let i=0;i<edge.length;i++){
    const x=i+2.45,z=2.74+i*.18,h=edge[i]-tail[i]
    if(i>1)for(let j=0;j<3;j++)wing(x,tail[i]+h*(j+.5)/3,z,1.05,h/3+.16,.58,[0x480f24,0x73152b,0x9b203b][j])
    wing(x,edge[i]-.43,z,1.59,i>9?3.62:2.49,1.62,0xbe3043)
    wing(x,edge[i]+.33,z-.69,1.27,1.09,.53,i%5===1?0xff7782:0xdf4852)
    if(i===7||i===12||i===17)wing(x,edge[i]-h*.5,z,1.28,h+1,1.49,0x8d2137)
  }
  for(let j=0;j<4;j++){
    wing(11-j*.75,9+j*.76,4.21,1.84-j*.29,1.39,1.31,0xe94958)
    wing(15+j*.88,3+j*.53,4.9,1.56,1.43,1.46,0xbd2f47)
  }
 }
}
{
 const b=piece("Gold chain","Bodywear","neck","body")
 for(const s of [-1,1])for(let j=0;j<7;j++)b((3.53-j*.49)*s,-.33-j*.64,-2.59,.82,.95,.44,j%2?0xb8780e:0xffd35f)
 b(0,-5.43,-2.79,2.45,2.45,.61,0xf4c34b);b(0,-5.43,-3.13,1.76,1.76,.16,0x512e11)
}
for(const [i,name] of ["Dark glider","Blue glider","Goldfish"].entries()){
 const b=piece(name,"Pets","pet","body")
 const c=[0x323340,0x3294cf,0xf59922][i],hi=[0x616779,0x75c7ee,0xffc339][i]
 b(-10,-3,0,3.95,2.48,4.79,c,4);b(-10,-2.48,.14,3.4,2.05,3.68,hi,4)
 b(-10,-2.75,2.6,2.56,1.51,1.8,c,4)
 for(const s of [-1,1]){
   b(-10+s*1.2,-2.65,-2.44,.66,.83,.29,0x120e25,4)
   b(-10+s*1.2,-2.47,-2.61,.28,.26,.09,i===0?0xff8425:0xffffff,4)
   for(let j=0;j<3;j++)b(-10+s*(1.95+j*.73),-3.15+j*.11,.52+j*.25,.95,.62,2.4-.53*j,j%2?hi:c,5)
   b(-10+s*.72,-2.73,3.79,1.27,2.26,1.13,hi,5)
 }
}
piece("Crown banner","Cloaks","back","body")(0,-8,2.71,10,16,.60,0x62538c,1,16)
// SHOP
// The indices in old outfits are permanent. The four shop slots start after the owner cloak.
{
 const b=piece("Glacier horns","Headwear","band","head")
 for(const s of [-1,1]){
  b(s*4.55,5,0,1,3,3.6,0x15213c)
  b(s*5.10,5,0,.38,2.18,2.65,0x347294)
  b(s*5.34,5,0,.21,1.34,1.65,0x68f3ff)
  const steps=[[4.2,6.4,-.41,1.9,0x153959],[4.84,7.41,-.35,1.63,0x177294],
    [5.35,8.46,0,1.4,0x26abc4],[5.41,9.54,.32,1.13,0x4ed7dd],
    [5.02,10.5,.55,.91,0x7cf4f2],[4.49,11.15,.74,.61,0xd0ffff]]
  for(const [x,y,z,w,c] of steps){
   b(s*x,y,z,w,w+.32,w,c)
   b(s*(x-.12),y+.08,z-w*.5,w*.25,w*.68,.06,0xadfaf2)
  }
 }
}
{
 const b=piece("Solar shades","Headwear","mask","head")
 b(0,3.88,-4.66,8.96,.3,.28,0xf6c670)
 b(0,3.41,-4.66,1.55,.24,.23,0xd1994c)
 for(const s of [-1,1]){
  b(s*4.47,3.64,-1.67,.27,.35,6.21,0x20212c)
  b(s*4.53,3.64,-3.92,.39,.38,1.42,0xe8b15a)
  b(s*2.41,3.05,-4.64,3.87,1.68,.26,0x24202a)
  b(s*2.41,2.17,-4.64,3.08,.34,.26,0xba8240)
  for(const [j,c] of [0x391c46,0x702655,0xbb4451,0xf49058].entries())
   b(s*2.41,3.53-j*.34,-4.81,3.43-(j===3?.47:0),.35,.13,c)
  for(let j=0;j<3;j++) b(s*2.41-.83+.23*j,3.47-.23*j,-4.91,.29,.23,.06,0xffdeba)
 }
}
{
 const b=piece("Tuxedo kitten","Pets","pet","head")
 b(0,9.6,.41,4.86,2.29,5.08,0x25273a)
 b(0,10.23,-2.22,4.69,3.38,3.18,0x191b27)
 for(const s of [-1,1]){
  b(s*1.68,11.96,-2.57,1.27,1.58,1.05,0x25273a)
  b(s*1.8,12.83,-2.52,.86,.55,.87,0x191b27)
  b(s*1.68,12.11,-3.12,.72,.89,.11,0xd0818d)
  b(s*1.18,10.31,-3.86,.67,.74,.2,0x95dbb0)
  b(s*1.15,10.5,-3.98,.23,.28,.1,0xf4fff7)
  b(s*.49,9.37,-3.9,.98,.67,.34,0xf9f2eb)
  b(s*1.57,8.64,-3.32,1.3,.81,1.8,0xf4eee8)
  for(let k=0;k<2;k++)b(s*1.64,9.31+k*.27,-4.03,1.38,.09,.09,0xbfc4d6)
 }
 b(0,9.71,-4.13,.51,.36,.29,0xf0949f)
 for(let i=0;i<7;i++) b(-2.22-i*.22,9.5+Math.sin(i*.49)*1.13,2.34-i*.69,.81,.87,.91,i>4?0xe4e7f1:0x37394e)
}
{
 const b=piece("Seraph wings","Wings","wings","body")
 for(const s of [-1,1]){
  const feather=(x,y,z,w,h,d,c)=>b(s*x,y,z,w,h,d,c,2*s)
  for(let i=0;i<14;i++){
   const x=2.45+i,z=2.74+i*.18,top=-1.5+i*.75
   const length=2+Math.sin(i/13*Math.PI)*12
   feather(x,top-length*.5,z,1.19,length+1,.82,0x8594b4)
   for(let j=0;j<3;j++){
    const span=length*(1-.31*j)
    feather(x,top-span*.5+.22*j,z,1.1,span+1.2,1.06+j*.35,[0xbdcae0,0xe0eafa,0xfffaf1][j])
    if(i>2)feather(x+.45,top-span+.21*j,z,.89,1.76,1.03+j*.35,[0xb0bfd8,0xd2e0f4,0xfffdf5][j])
   }
   if(i<6)feather(x,top+.22,z,1.22,1.13,1.94,i%2?0xfbecba:0xeabb67)
  }
 }
}

// Morn Originals: six coordinated collections. Existing indices 0–41 are immutable.
const collections=[
 ["Aurora",0x243c62,0x65e8ce,0xb3faff],
 ["Ember",0x492639,0xff8155,0xffd68c],
 ["Meadow",0x284b42,0x86c875,0xf3e9a4],
 ["Orbit",0x34305b,0x9caaff,0xe8deff],
 ["Dusk",0x3d294e,0xd67abb,0xffc8e6],
 ["Tide",0x153e51,0x4cc3e6,0xa9f2ff]
]
for(const [i,[name,base,accent,light]] of collections.entries()){
 // Fabric cloaks are animated in both renderers, without a borrowed texture.
 piece(name+" mantle","Cloaks","back","body")(0,-8,2.71,10,16,.6,base,1)
 const wing=piece(name+" fan wings","Wings","wings","body")
 for(const s of [-1,1]){
   const add=(x,y,z,w,h,d,c)=>wing(s*x,y,z,w,h,d,c,s*2)
   for(let j=0;j<12;j++){
     const x=3+j,z=3+j*.22,top=1+j*.58+(i%3)*Math.sin(j*.3)
     const length=2+Math.sin((j+1)/13*Math.PI)*(7+i%3*2)
     add(x,top-length/2,z,1.18,length,.7,base)
     add(x,top-length*.3,z-.15,.9,length*.59,.84,accent)
     add(x,top+.25,z,1.1,.85,1.1,light)
     if(j%3===0)add(x,top-length+.4,z,1,.9,.85,light)
   }
 }
 const head=piece(name+" circlet","Headwear","band","head")
 for(const s of [-1,1]){
   head(s*4.4,6.7,0,.55,1.2,8.9,base)
   head(s*3.2,7.65,-4.45,1.3,1.95,.65,accent)
   head(s*3.2,8.75,-4.45,.65,.65,.65,light)
 }
 head(0,6.7,-4.45,9,1.2,.55,base)
 head(0,6.7,4.45,9,1.2,.55,base)
 head(0,8.15,-4.65,2.2,2.5,.7,accent)
 head(0,8.65,-5.05,.85,.9,.22,light)
 const bag=piece(name+" expedition pack","Bodywear","back","body")
 bag(0,-5.4,4,7.5,8.4,3.4,base);bag(0,-2.6,5.85,7.2,2.4,.5,accent)
 bag(0,-6.6,6.1,5.8,2.7,1,accent);bag(0,-6,6.65,4.5,.35,.15,light)
 for(const s of [-1,1]){
   bag(s*3.3,-.2,0,1,.8,5.3,base);bag(s*3.3,-4,-2.5,1,8,.5,accent)
   bag(s*3.3,-4,-2.85,1.2,.9,.23,light)
   bag(s*4.15,-5.8,4,1.1,4,2.4,accent)
 }
 const pet=piece(["Snow sprout","Cinder fox","Moss turtle","Star moth","Plum owl","Bubble ray"][i],"Pets","pet","body")
 const px=-10
 pet(px,-3,0,4.3,3.5,4.5,base,4);pet(px,-1.45,-.25,3.8,2,3.8,accent,4)
 pet(px,-2,-2.25,3.2,1.35,.6,light,4)
 for(const s of [-1,1]){
   pet(px+s*1.12,-1.93,-2.61,.58,.66,.18,0x151b2e,4)
   pet(px+s*1.12,-1.77,-2.73,.19,.19,.08,0xffffff,4)
   pet(px+s*1.45,.1,-.4,1.1,1.5+(i%3)*.4,1.1,accent,4)
   pet(px+s*2.4,-3,0,1.2,.75,2.7,accent,5)
   pet(px+s*1.15,-4.6,-.8,1.05,.75,1.25,base,4)
 }
 pet(px,-2.6,2.6,1.15,1.3,2.2,accent,5)
 const buddy=piece(name+" beacon","Companions","companion","body")
 buddy(10,-2,1,3.8,3.8,3.8,base,4)
 buddy(10,-2,-1.05,3,2.7,.5,accent,4)
 buddy(10,-2,-1.35,1.8,.65,.18,light,4)
 buddy(10,.25,1,.75,1.5,.75,light,4)
 for(const s of [-1,1]){
   buddy(10+s*2.3,-2,1,.9,2.15,2.1,accent,5)
   buddy(10+s*1.1,-4.2,1,1.05,.85,1.05,light,5)
 }
 const suit=piece(name+" explorer suit","Suits","suit","suit")
 // Channels 10–15 follow body, head, right/left arms and right/left legs.
 suit(0,-4,-2.45,7.6,6.9,.7,base,10)
 suit(0,-3.4,-2.86,6.6,1.1,.25,accent,10)
 suit(0,-5.1,-2.86,2,2,.26,light,10)
 suit(0,-9,0,8.3,1.15,4.3,accent,10)
 suit(0,5.3,-4.45,7.6,.55,.42,light,11)
 for(const n of [12,13]){
   suit(n===12?-1:1,-2,0,4.35,3.5,4.35,base,n)
   suit(n===12?-1:1,-7.6,0,4.35,2.1,4.35,accent,n)
 }
 for(const n of [14,15]){
   suit(0,-4.2,-2.2,3.7,2.6,.55,base,n)
   suit(0,-10.5,0,4.35,2.3,4.4,accent,n)
   suit(0,-10.5,-2.3,2.9,.75,.25,light,n)
 }
 const aura=piece(name+" orbit","Auras","aura","body")
 for(let j=0;j<16;j++){
   const a=j*Math.PI/8,y=-17+(j%4)*.65,r=8.5+(j%2)*1.2
   aura(Math.cos(a)*r,y,Math.sin(a)*r,.6+(j%3)*.2,.6+(j%3)*.2,.6+(j%3)*.2,j%3===0?light:accent,6)
 }
}

// Original floating, rotating segmented rings. New IDs start at 90.
const haloColours=[
 ["Gold",0xffc34a],["Silver",0xe5f1ff],["Rose",0xff65a9],["Red",0xff414f],
 ["Orange",0xff8c24],["Lime",0xa7f34d],["Emerald",0x29d98e],["Cyan",0x4defff],
 ["Blue",0x4d79ff],["Violet",0xa570ff],["Magenta",0xe44be8],["Rainbow",0xffffff]
]
const rainbow=[0xff465c,0xff9b2c,0xffdf53,0x59e68b,0x40cfff,0x9b73ff]
for(const [i,[name,rgb]] of haloColours.entries()){
 const b=piece(name+" halo","Halos","halo","head")
 for(let j=0;j<24;j++){
   const a=j*Math.PI/12
   b(Math.cos(a)*5.4,10.3,Math.sin(a)*5.4,1.4,.6,1.4,i===11?rainbow[Math.floor(j/4)]:rgb,6)
 }
}
const retained = new Set([0,1,2,3,4,5,6,7,8,9,10,11,12,13,36,37,42,50,58,66,74,82,...Array.from({length:haloColours.length},(_,i)=>90+i)])
writeFileSync(new URL("../companion/locker.json",import.meta.url),JSON.stringify(items.map((item,i)=>retained.has(i)?item:{name:"",group:"Retired",slot:"retired",bone:"body",boxes:[]}))+"\n")
