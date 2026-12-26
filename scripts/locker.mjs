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
 const b=piece("Crimson wings","Bodywear","wings","body")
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
for(const drums of [true,false]){
 const b=piece(drums?"drums":"keys","Instruments","prop","body")
 if(drums){
  b(0,-18,-10,9,9,4,0x235279);b(0,-18,-12.2,8,8,.46,0xeff6ff)
  for(let j=-1;j<=1;j++)b(j,-18-Math.abs(j),-12.5,.8,.78,.28,0x292536)
  for(const s of [-1,1]){
    b(s*5,-12.37,-9.1,5.5,4.28,5.71,0x0b91c4)
    b(s*5,-9.8,-9.1,5.74,.45,5.9,0xcedef0,s<0?6:7)
    for(const y of [-10.4,-14.39])b(s*5,y,-9.1,5.86,.28,5.92,0x366185)
    for(const k of [-1,1])b(s*5+k*2,-12.36,-12,.24,3.98,.25,0xcedef0)
    b(s*10,-15.6,-7,.31,16,.31,0xb2c3da)
    b(s*10,-7.64,-7,5,.32,4.4,0xe4ad54)
    b(s*10,-7.26,-7,1.88,.42,1.9,0xf5c677)
    b(s*10,-7,-7,.53,.75,.53,0x58381b)
    b(s*10,-23.6,-7,2,.45,2,0x263043)
    b(s*5,-19,-8,.47,9.88,.47,0x858895)
  }
 }else{
  b(0,-9.84,-8.15,19,1.5,5,0xa71732)
  for(const s of [-1,1]) {
    b(s*6.6,-23.67,-8,2,.59,4,0x383d53)
    b(s*9.22,-9.41,-8.15,.58,1.27,5,0x831126)
    for(let i=0;i<3;i++)b(s*(7.98-i*.51),-8.95,-6.34,.33,.38,.47,0xf7ce42)
  }
  for(let j=-8;j<=8;j++){
    b(j,-9,-9,.91,.38,2.96,0xffffff,j===-6?6:j===6?7:0)
    if(j%3)b(j+.42,-8.72,-9.81,.35,.4,1.5,0x11121a)
  }
  for(const s of [-1,1])for(let j=0;j<14;j++)b(s*(6.5-j),-10.5-j,-8,1.39,1.4,1,0xb1b1b6)
 }
}
writeFileSync(new URL("../companion/locker.json",import.meta.url),JSON.stringify(items)+"\n")
