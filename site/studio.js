"use strict"
;(() => {
// The two pictures are already compressed PNGs. Store the three files in a
// regular ZIP so export works without a CDN, server or browser extension.
const strToU8 = text => new TextEncoder().encode(text)
function zipSync(files) {
  const local = [], directory = []
  let offset = 0, directorySize = 0
  for (const [path, data] of Object.entries(files)) {
    const name = strToU8(path)
    let crc = -1
    for (const byte of data) {
      crc ^= byte
      for (let i=0;i<8;i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
    }
    const header = new DataView(new ArrayBuffer(30))
    header.setUint32(0,0x04034b50,true)
    header.setUint16(4,20,true)
    header.setUint16(12,33,true) // 1980-01-01
    header.setUint32(14,~crc,true)
    header.setUint32(18,data.length,true)
    header.setUint32(22,data.length,true)
    header.setUint16(26,name.length,true)
    local.push(header,name,data)
    const entry = new DataView(new ArrayBuffer(46))
    entry.setUint32(0,0x02014b50,true)
    entry.setUint16(4,20,true)
    new Uint8Array(entry.buffer,6,26).set(new Uint8Array(header.buffer,4))
    entry.setUint32(42,offset,true)
    directory.push(entry,name)
    offset += 30 + name.length + data.length
    directorySize += 46 + name.length
  }
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0,0x06054b50,true)
  end.setUint16(8,directory.length/2,true)
  end.setUint16(10,directory.length/2,true)
  end.setUint32(12,directorySize,true)
  end.setUint32(16,offset,true)
  return new Blob([...local,...directory,end],{type:"application/zip"})
}
for(const tab of document.querySelectorAll("[data-jump]")){
  tab.onclick=()=>document.getElementById(tab.dataset.jump).scrollIntoView()
}
const $=id=>document.getElementById(id),w=80,h=128,board=$('design'),g=board.getContext('2d',{willReadFrequently:true})
function canvas(width,height){const c=document.createElement('canvas');c.width=width;c.height=height;return c}
const frame=canvas(w,h),ctx=frame.getContext('2d'),model=$('model')
let past=[],future=[],tool='pen',image=null,drag=null
const say=s=>$('msg').textContent=s
const snapshot=()=>g.getImageData(0,0,w,h)
function refreshHistory(){ $('undo').disabled=!past.length;$('redo').disabled=!future.length }
function save(before=snapshot()){past.push(before);if(past.length>64)past.shift();future=[];say('');refreshHistory()}
function undo(from,to){if(from.length){mode('pen');to.push(snapshot());g.putImageData(from.pop(),0,0);refreshHistory();draw()}}
$('undo').onclick=()=>undo(past,future);$('redo').onclick=()=>undo(future,past)
document.onkeydown=e=>{if(e.target.nodeName==='INPUT'||!(e.ctrlKey||e.metaKey))return
 if(['z','y'].includes(e.key.toLowerCase())){e.preventDefault();$(e.shiftKey||e.key.toLowerCase()==='y'?'redo':'undo').click()}}
function mode(name){
 cancelDrag();tool=name;if(name!=='move'){image?.src.close();image=null}
 $('position').hidden=name!=='move'
 for(const k of ['pen','line','erase','pick'])$(k).setAttribute('aria-pressed',String(k===name))
 board.style.cursor=name==='move'?'move':'crosshair'
}
for(const id of ['pen','line','erase','pick'])$(id).onclick=()=>mode(id)
function colour(c){$('colour').value=c;$('hex').textContent=c.toUpperCase();for(const b of $('swatches').children)b.classList.toggle('active',b.title===c)}
for(const hex of ['#090719','#ffffff','#ff4388','#ffad52','#ffe662','#54ecc1','#4faeff','#976af8']){
 let b=document.createElement('button');b.style.background=b.title=hex;b.onclick=()=>{colour(hex);if(tool!=='pen'&&tool!=='line')mode('pen')};$('swatches').append(b)
}
$('colour').oninput=e=>{colour(e.target.value);if(tool!=='pen'&&tool!=='line')mode('pen')};colour('#ff4388')
$('size').oninput=e=>$('px').textContent=e.target.value+' px'
$('pixel').onclick=()=>{ $('size').value='1';$('px').textContent='1 px';if(tool!=='line')mode('pen') }
function fill(c){g.fillStyle=c;g.fillRect(0,0,w,h)}
function replace(action){mode('pen');save();action();draw()}
$('blank').onclick=()=>replace(()=>fill('#090719'))
$('fill').onclick=()=>replace(()=>fill($('colour').value))
// Each template is the Companion's original PNG. No drawing or recolouring.
const chosen=Number(new URLSearchParams(location.search).get("cloak"))
const templates=window.MORN.cloaks.map((name,id)=>{
 const item=new Image()
 item.alt=name
 item.src=texture(id)
 return item
})
const initial=Number.isInteger(chosen)&&templates[chosen]?chosen:0
let active=initial
const menu=document.createElement('select')
menu.setAttribute("aria-label","Locker cloak")
for(const [id,template] of templates.entries()) menu.add(new Option(template.alt,String(id)))
menu.value=String(initial)
$('logo').parentElement.before(menu)
menu.onchange=()=>{active=Number(menu.value);$('logo').click()}
$('logo').textContent='Use cloak'
$('logo').onclick=async()=>{
 const item=templates[active]
 try {
  await item.decode()
  if(item===templates[active]) replace(()=>g.drawImage(item,0,0))
 }catch{say("Couldn't open that cloak. Choose another design or import a PNG.")}
}
templates[initial].decode().then(()=>{
 if(!past.length&&!future.length&&!drag){g.drawImage(templates[initial],0,0);draw()}
}).catch(()=>{if(!past.length&&!future.length&&!drag){fill('#090719');draw()}})
function layout(){
 if(!image)return
 const {src,x,y}=image,scale=Math.min(w/src.width,h/src.height)*Number($('zoom').value)/100
 fill('#090719');g.imageSmoothingEnabled=scale<1;g.imageSmoothingQuality='high'
 g.drawImage(src,x-src.width*scale/2,y-src.height*scale/2,src.width*scale,src.height*scale);draw()
}
$('zoom').oninput=layout
$('centre').onclick=()=>{if(image){image.x=40;image.y=64;layout()}}
async function load(f){
 if(!f)return
 if(!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>16777216)return say('Choose a PNG, JPEG or WebP up to 16 MB.')
 try{
  const src=await createImageBitmap(f)
  if(src.width*src.height>40000000){src.close();say("Choose an image under 40 megapixels.");return}
  cancelDrag();save();image?.src.close();image={src,x:40,y:64};$('zoom').value=100;mode('move');layout();if(matchMedia('(max-width:565px)').matches)$('canvas').scrollIntoView()
 }catch{say('That image could not be opened. Try a PNG.')}
}
$('choose').onclick=()=>$('file').click()
$('file').onchange=e=>{load(e.target.files[0]);e.target.value=''}
const stage=$('stage')
stage.ondragover=e=>{e.preventDefault();stage.classList.add('over')}
stage.ondragleave=()=>stage.classList.remove('over')
stage.ondrop=e=>{e.preventDefault();stage.classList.remove('over');load(e.dataTransfer.files[0])}
// The grid and magnification are DOM-only; canvas, PNG and pack keep their native pixels.
const surface=$('pixel-surface')
const MIN_SCALE=2, MAX_SCALE=24
let magnification=8
function zoomCanvas(next, preserve=true){
 const previous=magnification, before=surface.getBoundingClientRect(), viewport=stage.getBoundingClientRect()
 const cx=viewport.left+stage.clientWidth/2, cy=viewport.top+stage.clientHeight/2
 const px=Math.max(0,Math.min(w,(cx-before.left)/previous))
 const py=Math.max(0,Math.min(h,(cy-before.top)/previous))
 magnification=Math.max(MIN_SCALE,Math.min(MAX_SCALE,next))
 surface.style.setProperty('--pixel-scale',magnification+'px')
 $('zoom-level').value=magnification+'×'
 $('zoom-out').disabled=magnification===MIN_SCALE
 $('zoom-in').disabled=magnification===MAX_SCALE
 if(preserve&&previous!==magnification){
  const after=surface.getBoundingClientRect()
  stage.scrollLeft+=after.left+px*magnification-cx
  stage.scrollTop+=after.top+py*magnification-cy
 }
}
$('zoom-out').onclick=()=>zoomCanvas(magnification-2)
$('zoom-in').onclick=()=>zoomCanvas(magnification+2)
$('zoom-fit').onclick=()=>{
 const style=getComputedStyle(stage)
 const availableWidth=stage.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)
 const availableHeight=stage.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom)
 zoomCanvas(Math.floor(Math.min(availableWidth/w,availableHeight/h)),false)
 stage.scrollTo(0,0)
}
$('grid-toggle').onclick=()=>{
 const visible=surface.classList.toggle('show-grid')
 $('grid-toggle').setAttribute('aria-pressed',String(visible))
}
zoomCanvas(8,false)
function pos(e){
 const r=board.getBoundingClientRect()
 return [Math.max(0,Math.min(w-1,Math.floor(w*(e.clientX-r.left)/r.width))),
         Math.max(0,Math.min(h-1,Math.floor(h*(e.clientY-r.top)/r.height)))]
}
function coords([x,y]){ $('pixel-position').textContent='X '+(x+1)+' · Y '+(y+1) }
// Integer Bresenham rasterization: no anti-aliasing or gaps.
function raster([x,y],[endX,endY],d){
 const dx=Math.abs(endX-x),dy=-Math.abs(endY-y),sx=x<endX?1:-1,sy=y<endY?1:-1
 const offset=Math.floor(d.size/2)
 let error=dx+dy
 g.fillStyle=d.colour
 for(;;){
  g.fillRect(x-offset,y-offset,d.size,d.size)
  if(x===endX&&y===endY)break
  const twice=2*error
  if(twice>=dy){error+=dy;x+=sx}
  if(twice<=dx){error+=dx;y+=sy}
 }
}
function snapped([x,y],[endX,endY]){
 const dx=endX-x,dy=endY-y
 const angle=Math.round(Math.atan2(dy,dx)/(Math.PI/4))*Math.PI/4
 const sx=Math.round(Math.cos(angle)),sy=Math.round(Math.sin(angle))
 let length=Math.max(Math.abs(dx),Math.abs(dy))
 if(sx)length=Math.min(length,sx>0?w-1-x:x)
 if(sy)length=Math.min(length,sy>0?h-1-y:y)
 return [x+sx*length,y+sy*length]
}
function stroke(e){
 const p=pos(e);coords(p)
 if(!drag||drag.id!==e.pointerId)return
 const d=drag
 if(d.tool==='move'){
  image.x+=p[0]-d.last[0];image.y+=p[1]-d.last[1];layout()
 }else if(d.tool==='line'){
  g.putImageData(d.base,0,0)
  raster(d.start,e.shiftKey?snapped(d.start,p):p,d)
  draw()
 }else if(p[0]!==d.last[0]||p[1]!==d.last[1]){
  raster(d.last,p,d);draw()
 }
 d.last=p
}
function cancelDrag(){
 if(!drag)return
 const d=drag;drag=null
 if(d.tool==='move'&&image){image.x=d.origin[0];image.y=d.origin[1];layout()}
 else if(d.base){g.putImageData(d.base,0,0);draw()}
 if(board.hasPointerCapture(d.id))board.releasePointerCapture(d.id)
}
board.onpointerdown=e=>{
 if(e.button!==0||drag)return
 const p=pos(e);coords(p)
 if(tool==='pick'){
  colour('#'+Array.from(g.getImageData(...p,1,1).data.slice(0,3),n=>n.toString(16).padStart(2,'0')).join(''));mode('pen');return
 }
 board.setPointerCapture(e.pointerId)
 drag={id:e.pointerId,tool, start:p,last:p,size:Number($('size').value),
       colour:tool==='erase'?'#090719':$('colour').value,
       base:image?null:snapshot(),origin:image?[image.x,image.y]:null}
 if(!image){raster(p,p,drag);draw()}
}
board.onpointermove=stroke
board.onpointerup=e=>{
 if(drag?.id!==e.pointerId)return
 stroke(e)
 const d=drag;drag=null
 if(d.base)save(d.base)
}
board.onpointercancel=e=>{if(drag?.id===e.pointerId)cancelDrag()}
board.onlostpointercapture=e=>{if(drag?.id===e.pointerId)cancelDrag()}
board.onpointerleave=()=>{if(!drag)$('pixel-position').textContent='80 × 128 px'}
function paint(k){
 ctx.clearRect(0,0,w,h);ctx.drawImage(board,0,0)
 const style=$('effect').value
 ctx.save();ctx.fillStyle='white'
 if(style==='snow'||style==='stars')for(let i=0;i<32;i++){
 const x=(i*47+8)%80,y=(i*i*37+5*i+3)%128
 if(style==='snow'){ctx.globalAlpha=.5+i%5*.1;ctx.fillRect(x+Math.round(2*Math.sin(k*Math.PI/8+i)),(y+k*8)%128,1+i%2,1+i%2)}
 else{const a=(1+Math.cos(k*Math.PI/8+2.7*i))/2;ctx.globalAlpha=a*a;ctx.fillRect(x,y,1,1);if(a>.9){ctx.fillRect(x-1,y,3,1);ctx.fillRect(x,y-1,1,3)}}
 }
 if(style==='shine'){ctx.globalAlpha=.16;ctx.transform(1,0,-.35,1,k*11-30,0);ctx.fillRect(0,0,10,128);ctx.fillRect(14,0,2,128)}
 ctx.restore()
}
let player
function draw(){
 paint(Math.floor(performance.now()/100)%16)
 if(player) player.render()
 else {
  const m=model.getContext('2d')
  m.imageSmoothingEnabled=false
  m.drawImage(frame,160,106,480,768)
 }
}
$('reset').disabled=true
renderer().then(module=>module.mount(model,frame)).then(p=>{
 player=p
 $('reset').disabled=false
 $('skin-load').disabled=false
 $('skin-default').disabled=false
 model.setAttribute('aria-label','Your cape on _sp0x3l_. Drag or use arrow keys to rotate.')
 draw()
}).catch(()=>{
 model.setAttribute('aria-label','Flat cape preview')
 $('reset').hidden=true
 $('skin-status').textContent='Skin lookup unavailable without 3D preview.'
 document.querySelector('#preview .foot small').textContent="Flat preview · 3D unavailable"
 draw()
})
// Public Java Edition skin lookup. No authentication or design upload.
const skinApi='https://allmcskins.com/api/v1'
let lookup=null
function skinStatus(message,error=false){
 const status=$('skin-status')
 status.textContent=message
 status.dataset.error=String(error)
}
function stopLookup(){
 if(lookup){lookup.abort();lookup=null}
 $('skin-load').textContent='Load'
}
$('skin-form').onsubmit=async e=>{
 e.preventDefault()
 if(!player)return
 const username=$('skin-username').value.trim()
 if(!/^[a-zA-Z0-9_]{1,16}$/.test(username)){
  skinStatus('Enter a valid Java Edition username.',true);return
 }
 stopLookup()
 const request=new AbortController()
 lookup=request
 const timeout=setTimeout(()=>request.abort(),15000)
 $('skin-load').textContent='Loading…'
 skinStatus('Looking up '+username+'…')
 try{
  const res=await fetch(skinApi+'/profile/'+encodeURIComponent(username),{signal:request.signal,credentials:'omit',referrerPolicy:'no-referrer'})
  if(res.status===404||res.status===204)throw Error('Minecraft username not found.')
  if(!res.ok)throw Error('Skin lookup unavailable. Try again later.')
  const profile=await res.json()
  const uuid=profile.uuid, name=profile.name, variant=profile.skin?.model
  if(typeof uuid!=='string'||!(/^[a-f0-9]{32}$/i.test(uuid))||typeof name!=='string'||!(/^[a-zA-Z0-9_]{1,16}$/.test(name))||!['classic','slim'].includes(variant)){
   throw Error('No public skin was found for that username.')
  }
  const texture=await fetch(skinApi+'/skin/'+uuid+'.png',{signal:request.signal,credentials:'omit',referrerPolicy:'no-referrer'})
  if(!texture.ok)throw Error('Could not download the public skin.')
  const blob=await texture.blob()
  if(blob.type!=='image/png'||blob.size>262144)throw Error('Invalid skin image.')
  if(lookup!==request)return
  await player.setSkin(blob,variant,request.signal)
  if(lookup!==request)return
  $('skin-username').value=name
  model.setAttribute('aria-label','Your cape on '+name+'. Drag or use arrow keys to rotate.')
  skinStatus('Previewing '+name+' · '+variant+' arms')
 }catch(error){
  if(lookup===request)skinStatus(request.signal.aborted?'Skin lookup timed out. Try again.':error.message||'Skin lookup failed.',true)
 }finally{
  clearTimeout(timeout)
  if(lookup===request){lookup=null;$('skin-load').textContent='Load'}
 }
}
$('skin-default').onclick=()=>{
 if(!player)return
 stopLookup();player.resetSkin()
 $('skin-username').value=''
 model.setAttribute('aria-label','Your cape on _sp0x3l_. Drag or use arrow keys to rotate.')
 skinStatus('Default skin · _sp0x3l_')
}
$('reset').onclick=()=>player?.back()
$('effect').onchange=draw
setInterval(()=>{if(!document.hidden&&$('effect').value!=='none')draw()},100)
const blob=c=>new Promise((ok,fail)=>c.toBlob(b=>b?ok(b):fail(Error('PNG export failed')),'image/png'))
function download(b,ext){
 const a=document.createElement('a');a.download='Morn-'+($('name').value.replace(/[^a-zA-Z0-9_-]+/g,'-')||'Cape')+ext
 a.href=URL.createObjectURL(b);document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
$('png').onclick=async()=>{download(await blob(board),'.png');say('PNG saved. Import the PNG to edit this design again.')}
$('export').onclick=async()=>{
 try{
 const sheet=canvas(w,h*16),p=sheet.getContext('2d'),icon=canvas(128,128),q=icon.getContext('2d')
 for(let i=0;i<16;i++){paint(i);p.drawImage(frame,0,i*h)}
 q.fillStyle='#1b1a22';q.fillRect(0,0,128,128);q.drawImage(board,24,0)
 const meta={pack:{description:($('name').value.trim()||'My cape')+' · Morn • 2021 Fireworks cloak',min_format:[97,1],max_format:[97,1]}}
 const bytes=async c=>new Uint8Array(await(await blob(c)).arrayBuffer())
 const zip=zipSync({'pack.mcmeta':strToU8(JSON.stringify(meta)),'pack.png':await bytes(icon),'assets/morn/textures/cloth8.png':await bytes(sheet)})
 download(zip,'.zip')
 say('Your pack is ready. Keep it zipped and follow the steps below.')
 $('install').scrollIntoView({block:'nearest'})
 }catch{say('Could not export. Try again in Chrome or Edge.')}
}

})()
