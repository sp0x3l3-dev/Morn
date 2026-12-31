import { chromium } from "playwright"
import assert from "node:assert/strict"
import { readFile, mkdir } from "node:fs/promises"
import { createServer } from "node:http"
import { join, extname, resolve } from "node:path"

const root=resolve("_site")
const missing=[]
const server=createServer(async(req,res)=>{
  try{
    let path=decodeURIComponent(new URL(req.url,"http://localhost").pathname)
    if(path.endsWith("/"))path+="index.html"
    const file=resolve(root,"."+path)
    if(!file.startsWith(root+"/"))throw Error("Invalid path")
    const type={".html":"text/html",".js":"text/javascript",".css":"text/css",".png":"image/png",".woff2":"font/woff2",".svg":"image/svg+xml"}[extname(file)]
    const content=await readFile(file)
    res.writeHead(200,{"Content-Type":type||"application/octet-stream"})
    res.end(content)
  }catch{
    missing.push(req.url)
    console.error("Missing site asset",req.url)
    res.writeHead(404)
    res.end()
  }
})
await new Promise(r=>server.listen(0,"127.0.0.1",r))
const browser=await chromium.launch({headless:true,args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]})
try{
 const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true})
 const errors=[]
 page.on("pageerror",e=>errors.push(e.message))
 await page.goto("http://127.0.0.1:"+server.address().port+"/cape-studio/")
 await page.locator("#reset:not([disabled])").waitFor()
 await page.locator("#blank").click()
 assert.equal(await page.locator("#skin-status").textContent(),"Default skin · _sp0x3I_")
 assert.equal(await page.locator("#zoom-level").textContent(),"8×")
 assert.equal(await page.locator("#design").evaluate(el=>el.getBoundingClientRect().width),640)
 const pixel=async(x,y)=>page.locator("#design").evaluate((el,[x,y])=>[...el.getContext("2d").getImageData(x,y,1,1).data],[x,y])
 const pink=[255,67,136,255], blank=[9,7,25,255]
 async function point(x,y){
  await page.locator("#stage").scrollIntoViewIfNeeded()
  await page.locator("#stage").evaluate((stage,[x,y])=>{const r=stage.getBoundingClientRect(), b=stage.querySelector("canvas").getBoundingClientRect(); const px=b.left+(x+.5)*b.width/80,py=b.top+(y+.5)*b.height/128; if(px<r.left+12||px>r.right-20)stage.scrollLeft+=px-r.left-stage.clientWidth/2;if(py<r.top+12||py>r.bottom-20)stage.scrollTop+=py-r.top-stage.clientHeight/2},[x,y])
  const r=await page.locator("#design").boundingBox()
  return [r.x+(x+.5)*r.width/80,r.y+(y+.5)*r.height/128]
 }
 await page.mouse.click(...await point(5,5))
 assert.deepEqual(await pixel(5,5),pink)
 assert.deepEqual(await pixel(6,5),blank)
 await page.locator("#line").click()
 await page.mouse.move(...await point(10,10))
 await page.mouse.down()
 await page.mouse.move(...await point(20,10),{steps:3})
 await page.mouse.up()
 for(let x=10;x<=20;x++)assert.deepEqual(await pixel(x,10),pink)
 assert.deepEqual(await pixel(15,11),blank)
 await page.locator("#undo").click()
 assert.deepEqual(await pixel(15,10),blank)
 assert.deepEqual(await pixel(5,5),pink)
 await page.locator("#redo").click()
 assert.deepEqual(await pixel(15,10),pink)
 await page.locator("#line").click()
 await page.keyboard.down("Shift")
 await page.mouse.move(...await point(10,20))
 await page.mouse.down()
 await page.mouse.move(...await point(18,22))
 await page.mouse.up()
 await page.keyboard.up("Shift")
 assert.deepEqual(await pixel(18,20),pink)
 assert.deepEqual(await pixel(18,22),blank)
 await page.locator("#grid-toggle").click()
 assert.equal(await page.locator("#grid-toggle").getAttribute("aria-pressed"),"false")
 assert.deepEqual(await pixel(5,5),pink)
 await page.locator("#zoom-in").click()
 assert.equal(await page.locator("#zoom-level").textContent(),"10×")
 assert.equal(await page.locator("#design").evaluate(el=>el.width),80)
 for(let i=0;i<7;i++)await page.locator("#zoom-in").click()
 assert.equal(await page.locator("#zoom-level").textContent(),"24×")
 assert.equal(await page.locator("#design").evaluate(el=>el.getBoundingClientRect().width),1920)
 assert.equal(await page.locator("#zoom-in").isDisabled(),true)
 await page.locator("#zoom-fit").click()
 assert.ok(Number.parseInt(await page.locator("#zoom-level").textContent())<8)
 assert.equal(await page.locator("#stage").evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1),true)
 assert.deepEqual(await pixel(5,5),pink)
 const png=Buffer.from(await page.evaluate(()=>{
  const c=document.createElement("canvas");c.width=c.height=64
  const g=c.getContext("2d");g.fillStyle="#48e9a1";g.fillRect(0,0,64,64)
  return c.toDataURL("image/png").split(",")[1]
 }),"base64")
 const id="0123456789abcdef0123456789abcdef"
 await page.route("https://allmcskins.com/api/v1/**",async route=>{
  const url=route.request().url()
  const headers={"Access-Control-Allow-Origin":"*"}
  if(url.endsWith("/profile/PixelTester"))await route.fulfill({status:200,headers,contentType:"application/json",body:JSON.stringify({uuid:id,name:"PixelTester",skin:{model:"classic"}})})
  else if(url.endsWith("/skin/"+id+".png"))await route.fulfill({status:200,headers,contentType:"image/png",body:png})
  else await route.fulfill({status:404,headers,body:"not found"})
 })
 const before=await page.locator("#model").evaluate(el=>el.toDataURL())
 await page.locator("#skin-username").fill("PixelTester")
 await page.locator("#skin-load").click()
 await page.waitForFunction(()=>document.querySelector("#skin-status").textContent.includes("Previewing PixelTester"))
 assert.notEqual(await page.locator("#model").evaluate(el=>el.toDataURL()),before)
 await page.locator("#skin-username").fill("MissingPlayer")
 await page.locator("#skin-load").click()
 await page.waitForFunction(()=>document.querySelector("#skin-status").dataset.error==="true")
 assert.match(await page.locator("#model").getAttribute("aria-label"),/PixelTester/)
 assert.deepEqual(await pixel(5,5),pink)
 await page.locator("#skin-default").click()
 assert.equal(await page.locator("#skin-status").textContent(),"Default skin · _sp0x3I_")
 const [download]=await Promise.all([page.waitForEvent("download"),page.locator("#png").click()])
 assert.match(download.suggestedFilename(),/\.png$/)
 const exported=await readFile(await download.path())
 assert.equal(exported.readUInt32BE(16),80)
 assert.equal(exported.readUInt32BE(20),128)
 const [cloak]=await Promise.all([page.waitForEvent("download"),page.locator("#export").click()])
 assert.match(cloak.suggestedFilename(),/\.morncloak$/)
 const design=JSON.parse(await readFile(await cloak.path(),"utf8"))
 assert.equal(design.schema,1)
 const atlas=Buffer.from(design.atlas,"base64")
 assert.equal(atlas.readUInt32BE(16),80)
 assert.equal(atlas.readUInt32BE(20),2048)
 await mkdir("cape-smoke",{recursive:true})
 await page.screenshot({path:"cape-smoke/desktop.png",fullPage:true})
 await page.setViewportSize({width:390,height:844})
 await page.reload()
 assert.equal(await page.locator("#zoom-level").textContent(),"8×")
 await page.locator("#canvas").scrollIntoViewIfNeeded()
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true)
 assert.equal(await page.locator("#stage").evaluate(el=>el.scrollWidth>el.clientWidth),true)
 await page.screenshot({path:"cape-smoke/mobile.png",fullPage:true})
 assert.deepEqual(errors,[])
 assert.deepEqual(missing,[])
 console.log("Cape Studio browser smoke: pixel stamp, lines, Shift snap, undo/redo, grid, zoom, skin lookup, error/reset, PNG and mobile passed.")
}catch(e){throw e}finally{await browser.close();await new Promise(r=>server.close(r))}
