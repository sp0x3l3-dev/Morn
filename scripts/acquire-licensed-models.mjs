// Acquire explicitly licensed public files from their verified public model URLs.
// The downloaded files are reviewed and converted, never loaded from the network by Morn.
import { mkdir, writeFile } from "node:fs/promises"
import { brotliDecompressSync } from "node:zlib"
const sources=[
  {
    "key": "wings",
    "title": "wings",
    "author": "Michael Fuchs",
    "license": "CC-BY-3.0",
    "page": "https://poly.pizza/m/dw-IMS0xk71",
    "url": "https://static.poly.pizza/35c8088d-9bd7-4b68-ad60-c76323ec846d.glb.br"
  },
  {
    "key": "batwing",
    "title": "Bat wing",
    "author": "Poly by Google",
    "license": "CC-BY-3.0",
    "page": "https://poly.pizza/m/ci_ZOYQ5fRM",
    "url": "https://static.poly.pizza/de29d73e-1a42-4211-a55d-169d405cc87f.glb.br"
  },
  {
    "key": "cat",
    "title": "Cat",
    "author": "Quaternius",
    "license": "CC0-1.0",
    "page": "https://poly.pizza/m/2f54vbV0In",
    "url": "https://static.poly.pizza/7ccb71fe-dabb-4a6f-a98a-8992bb5e6bc7.glb.br"
  },
  {
    "key": "glasses",
    "title": "Glasses",
    "author": "iPoly3D",
    "license": "CC0-1.0",
    "page": "https://poly.pizza/m/LYEp20yfFh",
    "url": "https://static.poly.pizza/03bbb311-4de2-4a0c-93ba-e478141d5310.glb.br"
  },
  {
    "key": "mask",
    "title": "Mask",
    "author": "J-Toastie",
    "license": "CC-BY-3.0",
    "page": "https://poly.pizza/m/RqJn2J53Sd",
    "url": "https://static.poly.pizza/bab17cd6-346a-4d91-b02e-c3406697bb13.glb.br"
  },
  {
    "key": "jetpack",
    "title": "Jetpack",
    "author": "Roman Miller",
    "license": "CC-BY-3.0",
    "page": "https://poly.pizza/m/8VafbXInymc",
    "url": "https://static.poly.pizza/2e62f984-78e4-4148-abc1-070e9a20abc4.glb.br"
  },
  {
    "key": "turtle",
    "title": "Turtle",
    "author": "Poly by Google",
    "license": "CC-BY-3.0",
    "page": "https://poly.pizza/m/bXreDp3oSqy",
    "url": "https://static.poly.pizza/c7cd2a8e-fdc1-4a65-a42b-a923e358ad02.glb.br"
  },
  {
    "key": "butterfly",
    "title": "Butterfly",
    "author": "Poly by Google",
    "license": "CC-BY-3.0",
    "page": "https://poly.pizza/m/e9NAQQrCbLu",
    "url": "https://static.poly.pizza/f4173d1a-1694-4f86-b1f9-429cbb3542f6.glb.br"
  },
  {
    "key": "owl",
    "title": "Flying Owl",
    "author": "Google Data Arts Team",
    "license": "CC-BY-3.0",
    "page": "https://poly.pizza/m/LxDvGVarJ2",
    "url": "https://static.poly.pizza/a5e91ae0-cadd-4418-a57f-5e52f11a63b7.glb.br"
  },
  {
    "key": "bat",
    "title": "Bat",
    "author": "Quaternius",
    "license": "CC0-1.0",
    "page": "https://poly.pizza/m/hNO9XvjlKa",
    "url": "https://static.poly.pizza/4ae13ae9-c257-41ed-86b5-1b4760924ebc.glb.br"
  }
]
await mkdir("model-intake",{recursive:true})
const results=[]
for(const model of sources){
  try{
    const response=await fetch(model.url,{signal:AbortSignal.timeout(30000)})
    if(!response.ok)throw Error("HTTP "+response.status)
    const packed=Buffer.from(await response.arrayBuffer())
    const raw=packed.subarray(0,4).toString()==="glTF"?packed:brotliDecompressSync(packed)
    if(raw.subarray(0,4).toString()!=="glTF"||raw.readUInt32LE(4)!==2||raw.length>25e6||raw.readUInt32LE(8)!==raw.length)throw Error("Not a valid glTF binary")
    await writeFile("model-intake/"+model.key+".glb",raw)
    results.push({...model,status:"downloaded",bytes:raw.length})
    console.log(model.key,raw.length)
  }catch(error){results.push({...model,status:"unavailable",error:String(error)});console.warn(model.key,String(error))}
}
await writeFile("model-intake/sources.json",JSON.stringify(results,null,2))
