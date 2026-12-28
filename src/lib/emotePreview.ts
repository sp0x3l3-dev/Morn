import clips from "../../companion/emote-previews.json"

export const emotePreviews=clips
export type EmoteClip=typeof clips[number]
export function previewClip(id:number){return clips.find(clip=>clip.id===id)}
const smooth=(v:number)=>v*v*(3-2*v)
const limit=(v:number)=>Math.max(0,Math.min(1,v))
export function sampleEmote(clip:EmoteClip,elapsed:number){
  const age=Math.max(0,elapsed)*20
  const t=clip.loop?age%clip.duration:Math.min(clip.duration,age)
  let index=0
  while(index+1<clip.frames.length-1 && t>clip.frames[index+1]![0]!)index++
  const a=clip.frames[index]!,b=clip.frames[index+1]!
  const u=smooth((t-a[0]!)/(b[0]!-a[0]!))
  const weight=smooth(limit(age/5))*(clip.loop?1:smooth(limit((clip.duration-age)/6)))
  const angles=Array.from({length:12},(_,i)=>(a[i+1]!+(b[i+1]!-a[i+1]!)*u)*Math.PI/180*weight)
  return {angles,weight,t,finished:!clip.loop&&age>=clip.duration}
}
