// One mesh definition for the launcher and the Fabric render layer. Coordinates
// are in skin pixels, measured up and back from the player's neck.
export type Point = [number, number, number]
export type Face = [number, Point, Point, Point, Point]
export type Form = { root: Point; faces: Face[] }
export const crests = ["", "ears", "halo", "horns"] as const
export const plumes = ["", "dusk", "frost"] as const
export const marker = 0x4d524e

// A cross-section has a centre, width, depth and a signed tint. Positive
// tints catch the light, negative ones describe occlusion near joints.
type Ring = [number, number, number, number, number, number]
function sculpt(root: Point) {
  const faces: Face[] = []
  function tube(path: Ring[], sides = 8) {
    const rings = path.map(([x,y,z,w,d],i) => {
      const a = path[Math.max(0,i-1)]!, b = path[Math.min(path.length-1,i+1)]!
      const angle = Math.atan2(b[1]-a[1], b[0]-a[0])
      return Array.from({length:sides},(_,j):Point=>{
        const t = (j+.5)*2*Math.PI/sides
        const r = Math.cos(t)*w
        return [x-Math.sin(angle)*r, y+Math.cos(angle)*r, z+Math.sin(t)*d]
      })
    })
    for (let i=1;i<rings.length;i++) {
      const a=rings[i-1]!, b=rings[i]!
      for (let j=0;j<sides;j++) {
        const n=(j+1)%sides
        const tint = path[i]![5]+.095*Math.cos((j+1)*2*Math.PI/sides)
        faces.push([tint, a[j]!,a[n]!,b[n]!,b[j]!])
      }
    }
  }
  return { tube, form: { root, faces } }
}

function feathered(ice: boolean) {
  const m = sculpt([1.7, -2.1, 1.85])
  // A short inset hinge, an arched leading edge and overlapping flight feathers.
  m.tube([[0,0,0,.38,.44,0],[.7,.65,1.2,.84,.77,-.68],[2.6,2.9,1.7,.92,.72,-.44],
    [5.1,4.6,2,.78,.56,-.24],[8.8,5.8,1.65,.61,.42,.18],[12.7,7.2,.95,.4,.28,.49],
    [15.6,9,.25,.012,.025,.85]])
  for(let row=0; row<3; row++) {
    const count = 10-row
    for(let k=0;k<count;k++) {
      const f=k/(count-1), u=1-f
      const x=.5+7.2*u, y=.15+5.2*Math.pow(u,.8)
      const z=1.63+.58*row-.105*k
      const dx=(10.6-8*f)*(1-.26*row)
      const dy=(3.45-14.3*f)*(1-.32*row)+(ice? .85*(1-k%2):0)
      const length=Math.hypot(dx,dy)
      const bend=ice ? .22 : 1.26
      const point=(t:number,r:number,shade:number):Ring=>[
        x+dx*t-dy/length*bend*Math.sin(t*Math.PI),
        y+dy*t+dx/length*bend*Math.sin(t*Math.PI),
        z+.65*Math.sin(t*Math.PI)-t*t*1.25,r,.04+r*.30,shade]
      const tint=-.51+row*.12+.15*u+(ice ? .18 : 0)
      m.tube([point(0,.06,tint),point(.19,.83,tint-.18),point(.44,1.08,tint),
        point(.69,ice ? .86 : .72,tint+.24),point(.88,.39,tint+.54),point(1,.008,tint+.92)],6)
      m.tube([point(.04,.12,tint),point(.51,.115,tint+.63),point(.9,.015,tint+.76)].map(
        ([a,b,c,d,e,g]):Ring=>[a,b,c+.9*e+.21,d,e,g]),4)
    }
  }
  return m.form
}
function horns() {
  const m=sculpt([2.65,7.45,.3])
  const arc=(t:number,r:number,tint:number):Ring=>[
    3.85*Math.sin(t*2.56),4.9*t+.64*Math.sin(t*5.5),1.85*Math.sin(t*3.6)-2.9*t*t,
    r,r*.94,tint]
  const rings:Ring[]=[arc(0,1.03,-.7)]
  for(let k=0;k<10;k++) {
    const t=k*.09, w=1.36*(1-t)
    rings.push(arc(t+.023,w,-.68+.76*t),arc(t+.054,w*1.03,k===1||k===5 ? .86 : .16+t*.49),
      arc(t+.09,w*.82,-.5+.94*t))
  }
  rings.push(arc(.96,.095,.67),arc(1,.005,.98))
  m.tube(rings,10)
  return m.form
}
function ears() {
  const m=sculpt([2.55,7.65,-.45])
  m.tube([[0,0,0,1.77,.83,-.6],[.32,1,0,1.6,.69,-.48],[.86,2.55,.1,.97,.48,-.18],[1.63,4.65,.27,.04,.08,.61]])
  m.tube([[0,.64,-.66,1,.24,.14],[.44,1.27,-.6,.98,.27,.28],[1.24,3.66,-.08,.015,.06,.86]],6)
  return m.form
}
function halo() {
  const m=sculpt([0,10.2,0])
  for(const r of [4.05,4.58]) {
    for(let i=0;i<48;i++) {
      const pt=(n:number,y:number):Point=>[r*Math.cos(n*Math.PI/24),y+.34*Math.sin(n*Math.PI/24),r*Math.sin(n*Math.PI/24)]
      m.form.faces.push([r<4.2 ? .8 : .18,pt(i,-.13),pt(i+1,-.13),pt(i+1,.13),pt(i,.13)])
      if(i%8===0 && r>4.2) {
        const [x,y,z]=pt(i,0)
        m.tube([[x,y-.66,z,.01,.01,0],[x,y,z,.29,.3,.34],[x,y+.66,z,.01,.01,.98]],4)
      }
    }
  }
  return m.form
}

export const forms: Record<string,Form> = { dusk:feathered(false), frost:feathered(true), horns:horns(), ears:ears(), halo:halo() }
