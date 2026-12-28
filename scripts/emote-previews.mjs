// Export the exact game clips for the launcher. EmoteMotion.java is the source of truth.
import {readFileSync,writeFileSync} from "node:fs"
const source=readFileSync(new URL("../companion/EmoteMotion.java",import.meta.url),"utf8")
const begin=source.indexOf("public static final Clip[] CLIPS={")
const end=source.indexOf("\n    };",begin)
if(begin<0||end<0)throw Error("Cannot find emote clips")
const block=source.slice(begin,end)
const pattern=/clip\("([^"]+)",(\d+),(true|false),Effect\.(\w+),Prop\.(\w+),new int\[\]\{([^}]*)\},([\s\S]*?)(?=\n        clip\(|$)/g
const clips=Array.from(block.matchAll(pattern),([_,name,duration,loop,effect,prop,cues,body],index)=>{
  const frames=Array.from(body.matchAll(/\b([fz])\(([^)]+)\)/g),([_,kind,values])=>{
    const nums=values.split(",").map(Number)
    return kind==="z"?[nums[0],...Array(12).fill(0)]:nums
  })
  if(frames.length<2||frames[0][0]!==0||frames.at(-1)[0]!==Number(duration)||frames.some((f,i)=>f.length!==13||f.some(n=>!Number.isFinite(n))||(i&&f[0]<=frames[i-1][0])))throw Error("Invalid timeline: "+name)
  return {id:1000+index,name,duration:Number(duration),loop:loop==="true",effect,prop,cues:cues?cues.split(",").map(Number):[],frames}
})
const offers=JSON.parse(readFileSync(new URL("../companion/emote-shop.json",import.meta.url),"utf8"))
if(clips.length!==offers.length+8||offers.some((o,i)=>o.id!==clips[i+8].id||o.name!==clips[i+8].name))throw Error("Emote preview catalogue mismatches the game")
writeFileSync(new URL("../companion/emote-previews.json",import.meta.url),JSON.stringify(clips)+"\n")
console.log(clips.length+" game timelines exported")
