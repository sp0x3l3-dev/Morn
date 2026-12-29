import * as T from "three"

export type Sculpt = "rounded" | "organic" | "feather" | "gem" | "ring" | "panel"
export function sculptKind(model: { group:string; slot:string; name:string }, w:number,h:number,d:number,pattern:number):Sculpt {
  if(pattern>=0) return "panel"
  if(model.group==="Auras")return "gem"
  if(model.slot==="neck")return w<1.5?"ring":"gem"
  if(model.group==="Wings")return model.name==="Crimson wings"?"rounded":"feather"
  if(model.group==="Pets")return h>1.3*w&&d>0.4?"feather":"organic"
  if(model.name==="Glacier horns")return "gem"
  if(model.slot==="band"&&model.name.endsWith("circlet")&&w<2.5&&h>1.25)return "gem"
  return "rounded"
}
type Vertex=[number,number,number,number,number,number]
const templates=new Map<Sculpt,Vertex[]>()
const signed=(x:number,p:number)=>Math.sign(x)*Math.pow(Math.abs(x),p)
function template(kind:Sculpt){
  const stored=templates.get(kind)
  if(stored)return stored
  const vertices:Vertex[]=[]
  const ring=kind==="ring",gem=kind==="gem"
  const power=kind==="panel"?.16:kind==="rounded"?.40:gem?2:1
  const sides=gem?4:ring?12:12
  const levels=gem?2:ring?6:8
  function point(i:number,j:number):Vertex {
    const a=i/sides*Math.PI*2
    if(ring){
      const b=j/levels*Math.PI*2,r=.68+.32*Math.cos(b)
      return [r*Math.cos(a),r*Math.sin(a),Math.sin(b),Math.cos(a)*Math.cos(b),Math.sin(a)*Math.cos(b),Math.sin(b)]
    }
    const b=(j/levels-.5)*Math.PI
    const y=signed(Math.sin(b),power),k=signed(Math.cos(b),power)
    const x=k*signed(Math.cos(a),power),z=k*signed(Math.sin(a),power)
    const n=2/power-1
    const taper=kind==="feather"?.68+.32*(y+1)*.5:1
    return [x*taper,y,z*taper,signed(x,n),signed(y,n),signed(z,n)]
  }
  for(let j=0;j<levels;j++)for(let i=0;i<sides;i++){
    const a=point(i,j),b=point(i+1,j),c=point(i+1,j+1),d=point(i,j+1)
    if(gem){
      const m=(i+.5)/sides*Math.PI*2,ny=j===0?-1:1
      for(const v of [a,b,c,d]){v[3]=Math.sign(Math.cos(m));v[4]=ny;v[5]=Math.sign(Math.sin(m))}
    }
    // Minecraft uses a reflected Y axis and the launcher a reflected Z axis.
    // The ring parameterization winds the opposite way to the superellipsoid.
    vertices.push(...(ring?[a,d,c,a,c,b]:[a,b,c,a,c,d]))
  }
  templates.set(kind,vertices)
  return vertices
}

export function sculptGeometry(kind:Sculpt,w:number,h:number,d:number,rgb:number){
  const points=template(kind)
  const position:number[]=[],normal:number[]=[],color:number[]=[]
  const base=new T.Color(rgb)
  for(const [x,y,z,nx,ny,nz] of points){
    position.push(x*w/2,y*h/2,-z*d/2)
    const n=new T.Vector3(nx/w,ny/h,-nz/d).normalize()
    normal.push(n.x,n.y,n.z)
    // Light fabric/metal edges and darken recessed undersides. Vertex normals
    // supply continuous game lighting rather than a cube's six flat faces.
    const shade=.91+.09*Math.max(0,n.y)+.06*Math.max(0,-n.z)
    color.push(Math.min(1,base.r*shade),Math.min(1,base.g*shade),Math.min(1,base.b*shade))
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute("position",new T.Float32BufferAttribute(position,3))
  geometry.setAttribute("normal",new T.Float32BufferAttribute(normal,3))
  geometry.setAttribute("color",new T.Float32BufferAttribute(color,3))
  return geometry
}
