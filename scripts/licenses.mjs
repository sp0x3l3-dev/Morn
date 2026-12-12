import { readFileSync,writeFileSync } from "node:fs"
import { dirname,join } from "node:path"
import { execFileSync } from "node:child_process"
const meta=JSON.parse(execFileSync("cargo",["metadata","--locked","--format-version","1","--manifest-path","src-tauri/Cargo.toml"],{encoding:"utf8",maxBuffer:64*1024*1024}))
const direct=meta.resolve.nodes.find(node=>node.id===meta.resolve.root).dependencies
const rows=[]
const add=(ecosystem,name,version,scope,license,link,detail="")=>{
  if(!license)throw Error("Missing license for "+name)
  rows.push([ecosystem,name,version,scope,license,link,detail])
}
for(const pkg of meta.packages){
  if(pkg.id===meta.resolve.root)continue
  const note=pkg.license.includes("/")?"Original Cargo license syntax retained. Review the upstream license files.":""
  add("Rust",pkg.name,pkg.version,direct.includes(pkg.id)?"Direct":"Transitive",pkg.license,`https://crates.io/crates/${pkg.name}/${pkg.version}`,note)
  if(pkg.name==="libsqlite3-sys"){
    const header=readFileSync(join(dirname(pkg.manifest_path),"sqlite3/sqlite3.h"),"utf8")
    add("Bundled C","SQLite",header.match(/#define SQLITE_VERSION\s+"([^"]+)"/)[1],"Embedded by rusqlite","Public domain","https://sqlite.org/copyright.html")
  }
}
const {packages}=JSON.parse(readFileSync("package-lock.json","utf8"))
for(const [path,pkg] of Object.entries(packages)){
  if(!path)continue
  const name=path.split("node_modules/").pop()
  const scope=path==="node_modules/"+name&&(packages[""].dependencies[name]||packages[""].devDependencies[name])?"Direct":"Transitive"
  add("npm",name,pkg.version,scope+(pkg.dev?" · dev":"")+(pkg.optional?" · optional":""),pkg.license,`https://www.npmjs.com/package/${name}/v/${pkg.version}`,path)
}
const actions=new Set()
for(const name of ["pages","release"]){
  for(const m of readFileSync(".github/workflows/"+name+".yml","utf8").matchAll(/uses: (actions\/[\w-]+)@(v[\d.]+)/g)){
    if(actions.has(m[1]))continue
    actions.add(m[1])
    add("GitHub Action",m[1],m[2],"Build and deployment","MIT",`https://github.com/${m[1]}/tree/${m[2]}`)
  }
}
add("Font","Sora Variable",packages["node_modules/@fontsource-variable/sora"].version,"Bundled font","OFL-1.1","https://github.com/sora-xor/sora-font","See site/Sora-LICENSE.txt")
const quote=value=>'"'+String(value).replaceAll('"','""')+'"'
rows.sort((a,b)=>a.join(" ").localeCompare(b.join(" "),"en"))
rows.unshift(["Ecosystem","Dependency","Version","Scope","Declared license","Upstream","Notes"])
writeFileSync("DEPENDENCIES.csv",rows.map(cols=>cols.map(quote).join(",")).join("\r\n")+"\r\n")
console.log(rows.length-1,"entries")

