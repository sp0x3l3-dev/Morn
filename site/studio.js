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
function save(){past.push(snapshot());if(past.length>64)past.shift();future=[];say('');refreshHistory()}
function undo(from,to){if(from.length){mode('pen');to.push(snapshot());g.putImageData(from.pop(),0,0);refreshHistory();draw()}}
$('undo').onclick=()=>undo(past,future);$('redo').onclick=()=>undo(future,past)
document.onkeydown=e=>{if(e.target.nodeName==='INPUT'||!(e.ctrlKey||e.metaKey))return
 if(['z','y'].includes(e.key.toLowerCase())){e.preventDefault();$(e.shiftKey||e.key.toLowerCase()==='y'?'redo':'undo').click()}}
function mode(name){
 tool=name;drag=null;if(name!=='move'){image?.src.close();image=null}
 $('position').hidden=name!=='move'
 for(const k of ['pen','erase','pick'])$(k).setAttribute('aria-pressed',String(k===name))
 board.style.cursor=name==='move'?'move':'crosshair'
}
for(const id of ['pen','erase','pick'])$(id).onclick=()=>mode(id)
function colour(c){$('colour').value=c;$('hex').textContent=c.toUpperCase();for(const b of $('swatches').children)b.classList.toggle('active',b.title===c)}
for(const hex of ['#090719','#ffffff','#ff4388','#ffad52','#ffe662','#54ecc1','#4faeff','#976af8']){
 let b=document.createElement('button');b.style.background=b.title=hex;b.onclick=()=>{colour(hex);mode('pen')};$('swatches').append(b)
}
$('colour').oninput=e=>{colour(e.target.value);mode('pen')};colour('#ff4388')
$('size').oninput=e=>$('px').textContent=e.target.value+' px'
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
 if(!past.length&&!future.length){g.drawImage(templates[initial],0,0);draw()}
}).catch(()=>{if(!past.length){fill('#090719');draw()}})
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
  save();image?.src.close();image={src,x:40,y:64};$('zoom').value=100;mode('move');layout();if(matchMedia('(max-width:565px)').matches)$('canvas').scrollIntoView()
 }catch{say('That image could not be opened. Try a PNG.')}
}
$('choose').onclick=()=>$('file').click()
$('file').onchange=e=>{load(e.target.files[0]);e.target.value=''}
const stage=$('stage')
stage.ondragover=e=>{e.preventDefault();stage.classList.add('over')}
stage.ondragleave=()=>stage.classList.remove('over')
stage.ondrop=e=>{e.preventDefault();stage.classList.remove('over');load(e.dataTransfer.files[0])}
function pos(e){const r=board.getBoundingClientRect();return [Math.floor(w*(e.clientX-r.left)/r.width),Math.floor(h*(e.clientY-r.top)/r.height)]}
function stroke(e){
 if(!drag)return
 const [x,y]=pos(e),dx=x-drag[0],dy=y-drag[1]
 if(image){image.x+=dx;image.y+=dy;layout()}
 else{
 const size=Number($('size').value),off=Math.floor(size/2),count=Math.max(Math.abs(dx),Math.abs(dy),1)
 g.fillStyle=tool==='erase'?'#090719':$('colour').value
 for(let i=1;i<=count;i++)g.fillRect(Math.round(drag[0]+dx*i/count)-off,Math.round(drag[1]+dy*i/count)-off,size,size)
 draw()
 }
 drag=[x,y]
}
board.onpointerdown=e=>{if(e.button!==0)return;board.setPointerCapture(e.pointerId);const p=pos(e)
 if(tool==='pick'){colour('#'+Array.from(g.getImageData(...p,1,1).data.slice(0,3),n=>n.toString(16).padStart(2,'0')).join(''));mode('pen');return}
 if(!image)save();drag=p;stroke(e)}
board.onpointermove=stroke;board.onlostpointercapture=()=>drag=null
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
 model.setAttribute('aria-label','Your cape on _sp0x3l_. Drag or use arrow keys to rotate.')
 draw()
}).catch(()=>{
 model.setAttribute('aria-label','Flat cape preview')
 $('reset').hidden=true
 document.querySelector('#preview .foot small').textContent="Flat preview · 3D unavailable"
 draw()
})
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
