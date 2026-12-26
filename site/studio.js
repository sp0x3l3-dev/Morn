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
const frame=canvas(w,h),ctx=frame.getContext('2d'),model=$('model'),m=model.getContext('2d')
let past=[],future=[],tool='pen',image=null,drag=null,yaw=.27,turn=null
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
const logo=new Image()
logo.onload=()=>{if(!past.length&&!future.length){g.drawImage(logo,0,0);draw()}}
logo.src='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAACACAYAAACcL+6CAAAE0klEQVR4Xu3ZzWtcVRjH8a5qJmmbpCGpCXkp1SS2TQQF8aVoXVQwUJRWFFQEQbGtVVEsKqgFUcSlCxEpSjfqyj9D0IUbFy7cuxFcFFeK1ZEHeuXm95w79zn3d2cyGX+Lz2bmnOfe8yUv87JnbO9UV5rbgw9IHgUkKSBJAUkKSFJAkgKSFJCkgCQFJCkgSQFJCkhSQJICkhSQpIAkBSQpIEkBSQpIUkCSApIUkKSAJAUkKSBJAUkKSFJAkgKSFJCkgCQFJCkg6X8RcGZirvvs7Q9133/g6e4ja/e55xkjHfC7Zz7odt/8utLjR0+6PblGNuC1V79wwVLeu/9JtzfHSAb85szrLlQvRw4edjOiRjIgBqpz/Y0v3YwoBbwBZ0SNXMDJzqyLE4FzokYu4MrUsosTgXOiRi6gwTgROCNq6APuv+mge6wOxonAGVFDGfCrlSe63c3LTiexNuX31666QL1cuvusmxE1dAFPTR134QrXN95166tgpCq/vXLF7c0xdAExGsL1VabH6/8b/3LxU7cv11AFXByfd8HQz+svu329fL71ogtnTq+286FCOOBfG+9sO8hHC1tuDWN1fMnFqpIbsY6dpTzfzoprqoQC4gUKV5cfc2ubwtl1Hpw86mY0YWfA2Sb6AxIKiMPLzs3yvwo/rJ5zcyNwTi67d5yZO7824KHOnBuM7j2w5vZFnTiw7uZFMb/Kds84D9nZcR+qDXh84rAbnPL9rS+4vXW2pjbdnFxNIk6Pzbg5KXZ23ItaC2hwbx3c3xTOrYP7qww84D+b8cOsdBbc/hR78YyPoY8XT7v5VewecX+VgQc014695Wak4L6UK0tnw79utg6vgezecF8vOxLQ/LT2kptT9u0tz7s9qPy2zX7C8HlU9zbP7gn31NmxgAWcZX5cu+DWoT823nb7mIi4LmrHAz41c9e2WScnb3NrUsb3Trv7ME3+Hto94JqoHQ9o7th35L9Z+FzK+dkT7h4K0b+HxXq7Nj6XYygCmrmxue5852b3eApeH+H6FHubZ9fEx3MNTcCoyCt/g/v6ZSAB79zP/ZoUPll61F27iv2E4f4m6u59IAHt+ZyPolJyPj4q2Fs4nJPD7jlyNrwuaiWgrWPe1+5r8MWRwTlRf954mRQ9Wy+tBTSfLZ5xz9eJflFUBefVsXss9uacrUqrAY19KoNrqjw3e4+7Xq6cv4f4iVHu2VJaD2h+PXbJrUvBfU3h3BS7J9zX5GyoLwENfoeC2vw6oO5tXtU/qaZnK+tbQINrC39vpt+zMnq9zcO1BeZshb4GtH8Q9sFAef3l+VNuXVtsdvladu1e/6SYsxX6GrBsfWLZPdYv0Wu1cbaBBRxGbZxNARNnyjmbAibOlHM2BUycKedsCpg4U87ZFDBxppyzKWDiTDlnU8DEmXLOpoCJM+WcrTagvarHwWXRV/3DqI2z1QY0OLgM1+42eJ7cs4UCfrjwsBtu7HFcu9uwZwsFNPY9QpML7AYYsfjOJCIcsBD5u7BbNTlbdkDZTgFJCkhSQJICkhSQpIAkBSQpIEkBSQpIUkCSApIUkKSAJAUkKSBJAUkKSFJAkgKSFJCkgCQFJCkgSQFJCkhSQJICkhSQpIAkBSQpIEkBSQpIUkCSApIUkKSAJAUk/Qs3sm6KEplc1AAAAABJRU5ErkJggg=='
$('logo').onclick=()=>replace(()=>g.drawImage(logo,0,0))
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
function draw(){
 paint(Math.floor(performance.now()/100)%16)
 m.clearRect(0,0,800,980);m.save();m.translate(400,88);m.scale(24,24)
 m.fillStyle='#ff438831';m.beginPath();m.ellipse(0,32.5,12,2.45,0,0,Math.PI*2);m.fill()
 m.strokeStyle='#f8509d';m.lineWidth=.09;m.stroke()
 m.fillStyle='#0007';m.beginPath();m.ellipse(0,32,7,1.4,0,0,Math.PI*2);m.fill()
 const u=Math.cos(yaw),v=Math.sin(yaw)
 function block(x,y,z,a,b,d,base,side,top,cloth=false){
 const i=x*u-z*v,j=y-(x*v+z*u)*.17
 const edge=v>0?a:0
 m.save();m.transform(u,-v*.17,-v,-u*.17,i,j);m.fillStyle=top;m.fillRect(0,0,a,d);m.restore()
 m.save();m.transform(-v,-u*.17,0,1,i+edge*u,j-edge*v*.17);m.fillStyle=side;m.fillRect(0,0,d,b);m.restore()
 m.save();m.transform(u,-v*.17,0,1,i-v*d,j-u*d*.17)
 m.fillStyle=base;m.fillRect(0,0,a,b)
 if(cloth){m.imageSmoothingEnabled=false;m.drawImage(frame,0,0,a,b)}
 m.restore()
 }
 for(let s of [-4.1,.1]){block(s,20,-2,4,12,4,'#282535','#1d1b29','#53516a');block(s-.1,30,-2.1,4.2,2,4.2,'#ece6ef','#a399b9','#f9f5ff')}
 block(-4,8,-2,8,12,4,'#484455','#252433','#68647b')
 for(let s of [-8,4]){block(s,8,-2,4,12,4,'#454154','#282536','#615b75');block(s,17,-2,4,1,4,'#e44b8a','#9f3566','#ff98b5');block(s,18,-2,4,2,4,'#c89179','#925e55','#c89179')}
 block(-4,0,-4,8,8,8,'#332e43','#231f33','#514963')
 for(let i=0;i<8;i++){const n=[3,2,4,3,4,2,2,3][i];block(i-4,8-n,4,1,n,.03,i%2?'#453c55':'#40384d','#332d43','#494159')}
 block(-5,8,2.3,10,16,.58,'#090719','#0c0915','#4c455f',true)
 m.restore()
}
model.onpointerdown=e=>{turn=e.clientX;model.setPointerCapture(e.pointerId)}
model.onlostpointercapture=()=>turn=null
model.onpointermove=e=>{if(turn!==null){yaw=Math.max(-1.15,Math.min(1.15,yaw+(e.clientX-turn)*.012));turn=e.clientX;draw()}}
$('reset').onclick=()=>{yaw=0;draw()};$('effect').onchange=draw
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
