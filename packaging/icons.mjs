import {chromium} from 'playwright-core'
import fs from 'node:fs'
const browser=await chromium.launch({channel:process.env.BROWSER||'chrome'})
const page=await browser.newPage()
const svg=fs.readFileSync('public/mark.svg','utf8')
const icon=async(size,background=false)=>Buffer.from(await page.evaluate(async([svg,size,bg])=>{
 const canvas=document.createElement('canvas');canvas.width=canvas.height=size;const ctx=canvas.getContext('2d')
 const img=new Image();img.src='data:image/svg+xml;base64,'+btoa(svg);await img.decode()
 if(bg){ctx.fillStyle='#10121c';ctx.fillRect(0,0,size,size)}
 const inset=bg?size*.1:0
 ctx.drawImage(img,inset,inset,size-2*inset,size-2*inset)
 return canvas.toDataURL().split(',')[1]
},[svg,size,background]),'base64')
fs.writeFileSync('public/touch.png',await icon(192,true))
fs.writeFileSync('public/app.png',await icon(512,true))
const sizes=[16,24,32,48,64,128,256],head=Buffer.alloc(6+16*sizes.length),parts=[head]
head.writeUInt16LE(1,2);head.writeUInt16LE(sizes.length,4)
let offset=head.length
for(let [i,size] of sizes.entries()){
 const png=await icon(size),at=6+i*16
 head[at]=head[at+1]=size%256;head.writeUInt16LE(1,at+4);head.writeUInt16LE(32,at+6)
 head.writeUInt32LE(png.length,at+8);head.writeUInt32LE(offset,at+12)
 parts.push(png);offset+=png.length
}
fs.writeFileSync('packaging/pipulse.ico',Buffer.concat(parts))
await browser.close()
