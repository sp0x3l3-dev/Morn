import {useEffect, useState} from "react"
import {artworkIndex, versionArtwork} from "../lib/versionArtwork"

export const sceneDuration = 10_000

// Deal each scene once before repeating. Avoid the last scene on reshuffle.
export function shuffledScenes(previous=-1, random=Math.random){
  const order=versionArtwork.map((_, index)=>index)
  for(let i=order.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1))
    const swap=order[i]!
    order[i]=order[j]!
    order[j]=swap
  }
  if(order[0]===previous) [order[0],order[1]]=[order[1]!,order[0]!]
  return order
}

export function Scenery({version=""}:{version?:string}){
  const initial=artworkIndex(version)
  const [frames,show]=useState<number[]>([initial])
  useEffect(()=>{
    let current=initial
    let deck=shuffledScenes().filter(index=>index!==initial)
    const images=versionArtwork.map(src=>{
      const image=new Image()
      image.src=src
      return image
    })
    const advance=()=>{
      if(document.hidden || window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
         document.documentElement.dataset.reduced==="true")return
      if(!deck.length)deck=shuffledScenes(current)
      const next=deck[0]!
      if(!images[next]?.complete || !images[next]?.naturalWidth)return
      deck.shift()
      current=next
      show(old=>[...old.slice(-1),next])
    }
    const timer=window.setInterval(advance,sceneDuration)
    return ()=>window.clearInterval(timer)
  },[initial])
  return <span className="mc-scene" aria-hidden="true">
    {frames.map(index=><span key={index}>
      <img alt="" src={versionArtwork[index]} draggable={false}/>
    </span>)}
  </span>
}
