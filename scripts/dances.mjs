// A beat sheet is a sequence of right/left shoulder & elbow poses, plus footwork.
// Tick, arm pitches/rolls, head nod/turn, hips, elbows, knees, torso turn, two strikes.
import {readFileSync,writeFileSync} from "node:fs"
const original=JSON.parse(readFileSync(new URL("../src-tauri/emotes.json",import.meta.url)))
const library=[]
function save(name,group,poses,prop=""){
  library.push({name,group,slug:name.toLowerCase().replaceAll(" ","-"),prop,poses})
}
for(const d of original){
  save(d.name,"Classics",d.poses.map(([t,r,z,l,w,h,y,a,b])=>
    [t,r,z,l,w,h,y,a,b,-(9+Math.round(Math.abs(r)*.22)), -(9+Math.round(Math.abs(l)*.22)),
    7+Math.round(Math.abs(a)*.72+Math.abs(h)*.4),7+Math.round(Math.abs(b)*.72+Math.abs(h)*.4),Math.round(-y*.45),0,0]))
}
// Pitch, outward roll, elbow flexion. Left-side poses mirror roll.
const arm={
  a:[0,6,8], b:[-18,8,70],c:[-57,4,30],d:[-86,0,6],e:[-92,26,60],
  f:[-121,12,24],g:[-150,12,9],h:[-48,38,92],i:[-14,74,24],
  j:[0,100,12],k:[-15,128,42],l:[16,32,88],m:[-45,-28,47],
  n:[-86,-18,54],o:[32,10,48],p:[-31,-7,108],q:[-64,21,77],
  r:[-118,55,33],s:[-105,3,73],t:[-13,39,14],u:[-28,0,114],
  v:[24,50,60],w:[-8,14,86],x:[-57,-35,65],y:[-149,37,18],z:[-75,76,66]
}
const feet={
  step:[[-31,9,46,8],[-8,0,11,9],[9,-31,8,46],[0,-8,9,11]],
  hop:[[-23,-23,47,47],[10,-40,14,83],[-26,-26,56,56],[-49,12,88,15]],
  kick:[[-57,8,8,10],[-36,-13,82,16],[8,-57,10,8],[-13,-36,16,82]],
  slide:[[-9,29,10,8],[-14,4,25,27],[29,-9,8,10],[4,-14,27,25]],
  rest:[[-4,-6,8,11],[-6,-11,13,19],[-8,-5,15,10],[-5,-4,9,7]],
  bounce:[[-8,-8,11,11],[-25,-25,50,50],[-9,-9,18,18],[-16,-16,34,34]],
  sprint:[[-64,21,69,76],[-26,-10,34,20],[21,-64,76,69],[-10,-26,20,34]],
  crouch:[[-61,-59,108,103],[-72,-68,123,117],[-55,-57,93,99],[-67,-63,114,106]]
}
function phrases(group,rows) {
  for(const [name,seq,foot,tempo,twist,look=0,nod=0] of rows) {
    const keys=seq.split(" "), poses=[]
    for(let i=0;i<keys.length;i++){
      const [r,l]=keys[i], [rp,rz,re]=arm[r], [lp,lz,le]=arm[l]
      const turn=Math.round(twist*Math.cos(i*Math.PI/2))
      const tilt=Math.round(5*Math.sin(i*2*Math.PI/keys.length))
      poses.push([i*tempo,rp,-rz,lp,lz,nod+(name==="Nod"?tilt*4:tilt),look-turn,...feet[foot][i%4].slice(0,2),-re,-le,...feet[foot][i%4].slice(2),turn,0,0])
    }
    poses.push([keys.length*tempo,...poses[0].slice(1)])
    save(name,group,poses)
  }
}
phrases("Dance",[
 ["Side shuffle","id lb di bl","step",5,24],["Moon walk","ob ab bo ba","slide",8,14,0,-9],
 ["Disco point","gl ml gl bl lg lm lg lb","bounce",6,19],["Ripple","gi ri ji ti tg ir ij it","step",4,12],
 ["Heel tap","hw ai wh ia","kick",5,15],["Twist","bm xl mb lx","bounce",5,45],
 ["Running man","qp vo pq ov","sprint",5,17],["Windmill","ga ft ci dj ag tf ic jd","hop",4,18],
 ["Crossover","jj xx tt mm","step",6,12],["Slide left","it il jd bm","slide",6,-24,-15],
 ["Puppet","zz vl bb lv","bounce",7,31,0,12],["Freestyle","ko em cj gt vg ld mo tt","kick",6,20],
 ["Salsa","hl ee lh bb","step",5,28],["Sway","ty ir yt ri","slide",10,16],
 ["Body rock","cc uu oo ii","bounce",6,25],["Hop scotch","ti ll it aa","hop",6,10],
 ["Heel spin","ki xb ik bx","kick",7,50],["Shoulder pop","ht bt th tb","rest",4,12],
 ["Bounce","gg hh ii ww","bounce",4,10],["Skater","ot xd to dx","slide",7,32],
 ["Neon swing","ig hg gi gh","step",7,36],["Toe glide","do pb od bp","slide",5,17],
 ["Tango","he qe eq eh","step",8,38],["Jump style","vg ht gv th","kick",4,19]
])
phrases("Gestures",[
 ["Wave","aa fa ra fa ra fa ra ta","rest",5,7],["Clap","ii mm ii mm","rest",4,2],
 ["Point ahead","aa ca da da","rest",8,6,-10],["Facepalm","aa ua pa pa","rest",10,3,0,19],
 ["Shrug","aa hh zz hh","rest",8,6],["Hello","aa eg er eg","rest",6,9],
 ["High five","aa ga fa ea","step",7,10],["Think","bl ul pl ul","rest",12,4,-12,6],
 ["Heart","aa mm nn mm","rest",7,2],["Air hug","tt jj ii xx","rest",9,8],
 ["Stop","aa dd ed de","rest",6,5],["Look over there","aa ai aj aj","rest",7,4,35],
 ["Yawn","aa pa pk pk","rest",12,5,0,-18],["Flex","tt zz hh zz","bounce",8,18],
 ["Shy","aa pp uu pp","rest",9,8,0,15],["No way","aa xx ii xx","rest",5,30],
 ["Take a seat","aa cc bb bb","crouch",10,3],["Slow clap","tt mm tt mm","rest",11,5],
 ["Call me","aa qa ea qa","rest",7,8,-21],["Air kiss","aa pa da ca","rest",8,8],
 ["Look up","aa ag ak ag","rest",8,11,0,-34],["Stretch","aa ii yy gg","rest",10,7,0,-12],
 ["Show off","la lj ll jl","rest",8,25],["Come here","da ba da wa","rest",5,5],
])
phrases("Celebrate",[
 ["Champion","bb gg ww gg","hop",7,7],["Touchdown","aa yy gg yy","bounce",6,8],
 ["Encore","ii rr nn rr","step",6,16],["Goal","aa gg yy jj","sprint",6,19],
 ["Fist pump","ba ga ba fa","hop",5,12],["Confetti","cc bb yy ii","bounce",8,9],
 ["Victory lap","go fg og gf","sprint",6,22],["Team cheer","gg ee dd ee","step",5,9],
 ["Double high five","hh ff hh ff","hop",7,7],["Take a bow","ii tt mo ma","rest",10,2,0,28],
 ["Hooray","ta kk ag ga","hop",5,10],["Festival","ki jj ik jj","bounce",6,23],
 ["Firecracker","aa ll yy tt","hop",4,6],["Raise the roof","ee gg ee gg","bounce",5,11],
 ["Crowd wave","jj jy yy yj","slide",7,17],["Winner","bb gy lg hg","step",8,22]
])
phrases("Action",[
 ["Shadow boxing","pp dp pp pd","step",4,23],["Sprint","bo qo ob oq","sprint",4,26],
 ["Karate chop","fa da ab af ad ba eh he","kick",5,21],["Jumping jacks","aa ii yy ii","hop",5,0],
 ["Swimmer","go di og id","slide",7,24],["Sneak","bc bw cb wb","crouch",7,17],
 ["Power stance","bb hh tt bb","bounce",8,5],["Goalkeeper","aa ij gg ji","hop",6,14],
 ["Archery","aa dc dp dp","rest",8,36,-15],["Dodge","pp bb hh bb","crouch",6,42],
 ["Push","cc bb dd cc","step",7,11],["Climb","gb dl bg ld","sprint",6,10,0,-23],
 ["Flying","aa ff ii yy","slide",10,16],["Box step","dw pp wd pp","kick",6,26],
 ["Balance","tt ji ij tt","step",11,11],["Squat","aa dd cc dd","crouch",8,5]
])
// Each score drives both wrists and the instrument. A strike is followed by recovery.
for(const [name,score,tempo] of [
  ["Drum roll","rlrlrlrb",3],["Backbeat","r-lbr-l-",5],["March","rrllb-rl",4],["Tom break","lrbrlb--",5],
  ["Shuffle beat","r-lrl-rb",4],["Double time","rrblrlbb",3],["Fill","rl-lrrbl",4],["Final clash","b-r-l-b-",6],
  ["Piano","rlb-lr-b",6],["Organ","b--lbb-r",7],["Electric keys","rlrrl-bl",4],["Synth run","rrrlllb-",4],
  ["Two hands","b-b-rlrl",5],["Key cascade","llrlbrrl",4],["Jazz keys","l-rbl--r",6],["Piano finale","lrllrrbb",5]
]){
  const prop=library.length<96?"drums":"keys", frames=[]
  for(let i=0;i<=score.length*2;i++){
    const n=i%(score.length*2),c=score[n>>1],r=+(n%2===0&&"rb".includes(c)),l=+(n%2===0&&"lb".includes(c))
    const drum=prop==="drums"
    frames.push([Math.round(i*tempo/2),drum?-24:-32,-4,drum?-24:-32,4,9+r*5,l*8-r*8,-6-r*6,-6-l*6,
      drum?r?-37:-77:r?-39:-61,drum?l?-37:-77:l?-39:-61,13+r*9,13+l*9,0,r,l])
  }
  save(name,"Instruments",frames,prop)
}
// Append-only. The position is part of the per-instance file format.
phrases("Dance",[
 ["Solar sweep","at if yy fi","step",9,22],["Cross step","mm hv jj vh","step",6,24],
 ["Spin cycle","oj qo ji oq jo io hj ot","slide",4,62],["Can can","la lb ll bl","kick",6,10],
 ["Hand jive","bb mm ww xx ll mh hl ii","bounce",4,8],["Dip","id en qh ci","crouch",9,14],
 ["Swing out","la bi kj ht al ib jk th","step",6,42],["Speed shuffle","ae vm eq ml","sprint",4,17],
 ["Slow dance","lw wn lw ww","slide",12,21],["Jig","hh kk ww zz","kick",5,8],
 ["Freestep","aq ol qa lo","step",4,20],["Ballet","gg ri jj ir","slide",10,31,0,-20],
 ["Twist and snap","xe tv ex vt","step",5,44],["Hand roll","db cq bd qc","bounce",3,12],
 ["V step","dd gi yy ig","step",5,26],["Lasso","rl gl fl el","hop",6,22],
 ["Ripple hop","jj js gg sj","hop",5,19],["Box glide","ho nh oh hn","slide",8,21],
 ["Pendulum","kv is vk si","bounce",8,16],["Limbo","it ii ti aa","crouch",8,27,0,-43],
 ["Broken robot","dv vi lc el vi iv xv dd","rest",7,29],["Double kick","it kh lg ib","kick",4,16],
 ["Spin and clap","jj wm mm mw","step",6,57],["Shuffle slide","fo bl of lb it qd ti dq","slide",5,14]
])
phrases("Gestures",[
 ["Nod","aa aa aa aa","rest",5,0,0,12],["Shake head","bb aa bb aa","rest",5,32],
 ["Peekaboo","pp uu zz pp","rest",7,3,0,7],["Hands up","aa gg gg tt","rest",6,2],
 ["Time out","aa cn nc xx","rest",7,13],["Apology","aa mm ww aa","rest",8,0,0,24],
 ["Waiting","ll ll bl ll","rest",12,22,-7,8],["Double point","aa cc dd ii","step",7,12],
 ["Listen","ta ha za ha","rest",8,15,23],["Look behind","aa ta aa at","rest",8,48,9],
 ["Make way","bb dx ii xd","step",6,12],["Big surprise","aa ww uu kk","hop",6,7,0,-12],
 ["Cold shiver","xx mm pp xx","rest",3,8],["Knock knock","ab ac aw ac","rest",5,10],
 ["Read the room","lh ln hl nl","rest",10,42,4],["Farewell","af ar af ar at aa aa at","rest",7,12]
])
phrases("Action",[
 ["Fast dodge","aw vw wa wv","step",3,38],["Lift off","aa oo hh yy","hop",7,0,0,-21],
 ["Dive","tt yy gg ff","sprint",5,4,0,-23],["Kayak","ed wl de lw","crouch",7,37],
 ["Pull up","yy hh gg zz","crouch",8,6,0,-15],["Dribble","db ab cb ab","step",4,9,7,22],
 ["Hurdles","xi bf ix fb","kick",4,21],["Uppercut","pp wp gp ep","bounce",4,32],
 ["Free throw","aa pp ee ff","hop",6,5,6,-20],["Power up","aa ll hh gg","bounce",9,11,0,-18],
 ["Stretch left","aa gi ki hi","rest",10,29,18],["Side kick","pp hh ji pp","kick",5,41],
 ["Ski","dd vv oo ww","slide",6,8,0,7],["Ready set","oa ow wo ao","crouch",5,20,0,13],
 ["March in place","db aw bd wa","sprint",6,6],["Crane","aa iz zi jj","kick",10,22]
])
phrases("Celebrate",[
 ["Big finish","ee xx yy ii","hop",7,12],["Overtime","oo gg oh go","sprint",6,25],
 ["Winners circle","jj yr gg ry","step",5,45],["Wave to fans","ai ag ar ag ij yy ry yr","slide",7,20],
 ["Hat trick","fa aa af aa gg hh gg yy","hop",6,11],["Crowd clap","xx kk nn kk","bounce",5,12],
 ["Fire up","hh zz hh yy","hop",4,3],["Air horn","ae ap ad ag","rest",5,13,18,-18],
 ["Champagne pop","bb pp ji ky","step",8,23],["Raise the cup","aa bb nn gg","rest",9,8,0,-16],
 ["Medal pose","mm ww ll tt","rest",9,6,0,18],["Look at me","ll hd dh kk","step",7,22],
 ["Spotlight","ij ig yj gg","slide",8,16],["Home run","mm mx xx jj","step",7,49],
 ["Champion strut","zo ol oz lo","step",8,15,4,-8],["Final whistle","pa da ij jj","rest",7,20]
])
if(library.length!==176 || new Set(library.map(d=>d.slug)).size!==176) throw Error("Check dance list")
writeFileSync(new URL("../companion/dances.json",import.meta.url),"[\n"+library.map(x=>JSON.stringify(x)).join(",\n")+"\n]\n")
