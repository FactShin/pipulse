import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
const read=(p)=>fs.readFileSync(p,'utf8')
const go=(...args)=>execFileSync('go',args,{encoding:'utf8'}).trim()
const modules=new Map()
for(const row of go('list','-deps','-f','{{if .Module}}{{.Module.Path}}|{{.Module.Dir}}{{end}}','.').split(/\r?\n/)){
 const [id,dir]=row.split('|')
 if(id&&id!=='pipulse')modules.set(id,dir)
}
modules.set('Go runtime',go('env','GOROOT'))
for(const id of ['react','react-dom','scheduler','lucide-react','@fontsource-variable/inter','@fontsource-variable/manrope','qrcode','dijkstrajs']){
 modules.set(id,path.resolve('node_modules',id))
}
let result='PiPulse 1.0.0 | Bundled third-party licenses\n'
for (const [id,folder] of modules){
 const file=fs.readdirSync(folder).find(v=>/^licen[cs]e(\.(txt|md))?$/i.test(v))
 if(!file)throw Error('License missing for '+id)
 result+='\n\n'+id+'\n'+'='.repeat(id.length)+'\n'+read(path.join(folder,file))+'\n'
}
fs.writeFileSync('NOTICES.txt',result)
