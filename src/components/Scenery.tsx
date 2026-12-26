import {useEffect, useRef, useState} from "react"
import {useArtwork} from "../lib/engine"

export const sceneDuration = 10_000

// Deal each scene once before repeating. Avoid the last scene on reshuffle.
export function shuffledScenes(previous=-1, random=Math.random){
  const order=[0,1,2,3,4,5,6]
  for(let i=order.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1))
    const swap=order[i]!
    order[i]=order[j]!
    order[j]=swap
  }
  if(order[0]===previous) [order[0],order[1]]=[order[1]!,order[0]!]
  return order
}

type Scene={index:number; left:string; right:string}
function LoadScene({index, ready}:{index:number;ready:(s:Scene)=>void}){
  const left=useArtwork(`scene-${index}-left`)
  const right=useArtwork(`scene-${index}-right`)
  useEffect(()=>{
    if(!left||!right)return
    let current=true
    const decode=(url:string)=>{const image=new Image();image.src=url;return image.decode()}
    Promise.all([decode(left),decode(right)]).then(()=>{
      if(current)ready({index,left,right})
    }).catch(()=>{/* Keep the last complete pair while offline. */})
    return ()=>{current=false}
  },[left,right,index,ready])
  return null
}

export function Scenery(){
  const [deck,deal]=useState(()=>shuffledScenes())
  const [loaded,ready]=useState<Scene>()
  const [frames,show]=useState<Scene[]>([])
  const pending=useRef<Scene|undefined>(undefined)
  const first=frames.length===0
  useEffect(()=>{
    if(!loaded||loaded.index!==deck[0])return
    if(first){
      show([loaded])
      deal(d=>d.slice(1))
    }else pending.current=loaded
  },[loaded,first,deck])
  useEffect(()=>{
    function advance(){
      if(document.hidden)return
      const next=pending.current
      pending.current=undefined
      if(next)show(old=>old.at(-1)?.index===next.index?old:[...old.slice(-1),next])
      deal(d=>d.length>1?d.slice(1):shuffledScenes(d[0]))
    }
    // A missing first scene should never leave the banner blank for a full cycle.
    const interval=window.setInterval(advance,first?2200:sceneDuration)
    return ()=>window.clearInterval(interval)
  },[first])
  return <span className="mc-scene" aria-hidden="true">
    <LoadScene index={deck[0]!} ready={ready}/>
    {frames.map(scene=><span key={scene.index}>
      <img alt="" src={scene.left} draggable={false}/><img alt="" src={scene.right} draggable={false}/>
    </span>)}
  </span>
}
