import { useEffect, useRef, useState } from "react"
import { Play, Pause, RotateCcw, RotateCw, Volume2, VolumeX } from "lucide-react"
import { useReducedMotion } from "framer-motion"
import type { EmoteClip } from "../lib/emotePreview"
import type { createEmotePreview } from "../lib/emotePreviewStage"
import { Dialog } from "./Shared"

export function EmotePreview({clip,close}:{clip:EmoteClip;close:()=>void}){
  const canvas=useRef<HTMLCanvasElement>(null)
  const stage=useRef<ReturnType<typeof createEmotePreview> | undefined>(undefined)
  const audio=useRef<HTMLAudioElement>(null)
  const reduced=useReducedMotion()
  const [playing,setPlaying]=useState(!reduced)
  const [sound,setSound]=useState(false)
  const [error,setError]=useState("")
  const [ready,setReady]=useState(false)
  const playRef=useRef(playing)
  playRef.current=playing
  useEffect(()=>{
    let gone=false
    void import("../lib/emotePreviewStage").then(({createEmotePreview})=>{
      if(gone||!canvas.current)return
      stage.current=createEmotePreview(canvas.current,clip,()=>setPlaying(false))
      stage.current.play(playRef.current)
      setReady(true)
    }).catch(()=>{if(!gone)setError("Could not start the 3D preview. Check WebGL support.")})
    return()=>{gone=true;stage.current?.dispose();stage.current=undefined}
  },[clip])
  useEffect(()=>{stage.current?.play(playing)},[playing])
  useEffect(()=>{
    const player=audio.current
    if(!player)return
    if(sound&&playing)void player.play().catch(()=>setSound(false))
    else player.pause()
  },[sound,playing])
  function replay(){
    stage.current?.replay()
    if(audio.current)audio.current.currentTime=0
    setPlaying(true)
  }
  function toggleSound(){
    const player=audio.current
    if(!player)return
    if(!sound&&playing){player.volume=.55;void player.play().catch(()=>setSound(false))}
    else player.pause()
    setSound(!sound)
  }
  return <Dialog title={clip.name+" · Preview"} close={close}>
    <div className="stack">
      <div className="row"><small>{clip.loop?"Looping emote":(clip.duration/20).toFixed(1)+"s emote"}</small>
        <div className="push"/><small>Guest preview · no account required</small></div>
      <canvas ref={canvas} aria-label={clip.name+" 3D animation preview"}
        style={{width:"100%",height:320,display:"block",background:"radial-gradient(ellipse at center,#3e2b4a,#14111f)",borderRadius:12}}/>
      {error?<p role="alert" className="warning">{error}</p>:!ready?<small role="status">Loading preview…</small>:null}
      <div className="row wrap">
        <button className="primary" disabled={!ready} onClick={()=>setPlaying(!playing)}>{playing?<Pause size={15}/>:<Play size={15}/>} {playing?"Pause":"Play"}</button>
        <button className="soft" disabled={!ready} onClick={replay}><RotateCcw size={15}/> Replay</button>
        <button className="soft" disabled={!ready} onClick={()=>stage.current?.rotate(Math.PI/4)}><RotateCw size={15}/> Rotate</button>
        {clip.loop&&<button className="soft" disabled={!ready} aria-pressed={sound} onClick={toggleSound}>{sound?<Volume2 size={15}/>:<VolumeX size={15}/>} {sound?"Sound on":"Sound off"}</button>}
      </div>
      {clip.loop&&<audio ref={audio} loop preload="none" src={new URL("../../companion/audio/moon_bounce.ogg",import.meta.url).href}/>}
      <small>{clip.loop?"Music preview is optional.":"Game sound cues are played in Minecraft."} Previewing does not unlock or spend coins.</small>
    </div>
  </Dialog>
}
