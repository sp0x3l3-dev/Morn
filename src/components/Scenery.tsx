import {useEffect, useState} from "react"
import {invoke} from "@tauri-apps/api/core"
import {useUi} from "../lib/store"
import {useArtwork} from "../lib/engine"
import {artworkIndex, keyArtwork, officialArtwork, releaseArtworkKind, versionArtwork, type EditorialArtwork} from "../lib/versionArtwork"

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
  const kind=releaseArtworkKind(version)
  const known=officialArtwork(version)
  const remote=useArtwork(kind ?? "release-0.0",!!kind&&!known)
  const release=known ?? (remote && kind ? {image:remote,title:`Minecraft Java Edition ${version}`,version} : undefined)
  const pictures:EditorialArtwork[] = release ? [keyArtwork,release] : [keyArtwork]
  const [loaded,markLoaded]=useState<string[]>([])
  const [showRelease,chooseRelease]=useState(false)
  const keyReady=loaded.includes(keyArtwork.image)
  const releaseReady=!!release && loaded.includes(release.image)
  const active=showRelease && releaseReady ? release : keyReady ? keyArtwork : releaseReady ? release : undefined
  const displaying=!!active
  useEffect(()=>{
    if(!keyReady||!releaseReady)return
    const timer=window.setInterval(()=>{
      if(document.hidden || window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
         document.documentElement.dataset.reduced==="true")return
      chooseRelease(old=>!old)
    },sceneDuration)
    return ()=>window.clearInterval(timer)
  },[keyReady,releaseReady])
  const initial=artworkIndex(version)
  const [frames,show]=useState<number[]>([initial])
  useEffect(()=>{
    if(displaying||!version)return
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
  },[initial,displaying,version])
  return <><span className="mc-scene" aria-hidden="true">
    {frames.map(index=><span key={index}>
      <img alt="" src={versionArtwork[index]} draggable={false}/>
    </span>)}
    {pictures.map(picture=><span key={picture.image} className="official-scene" style={{opacity:active?.image===picture.image?1:0}}>
      <img alt="" src={picture.image} draggable={false} referrerPolicy="no-referrer"
        onLoad={()=>markLoaded(old=>old.includes(picture.image)?old:[...old,picture.image])}
        onError={()=>markLoaded(old=>old.filter(image=>image!==picture.image))}/>
    </span>)}
  </span>{active && <button className="art-credit" title={active.title+" · Read on minecraft.net"}
    onClick={()=>void invoke("open_minecraft_artwork",{version:active.version}).catch(error=>useUi.getState().notify(String(error)))}>
    {active.version ? "Release artwork" : "Minecraft key art"} · Mojang ↗
  </button>}</>
}
