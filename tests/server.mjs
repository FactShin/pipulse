import assert from 'node:assert/strict'
const base="http://127.0.0.1:"+(process.env.TEST_PORT||8732)+"/api/"
const get=async(k,o={})=>(await fetch(base+k,{headers:{"X-PiPulse":1},...o})).json()
console.log(await get('settings'))
let d=await get('dashboard')
console.log(d.error,d?.minutes?.length,d.minutes?.map(x=>x.total),d.missing,d.minutes?.reduce((a,b)=>a+b.total,0))
assert(d.summary.queries.total>0)
console.log(await get('check',{method:"POST",body:JSON.stringify({domains:["doubleclick.net","example.com","app-measurement.com"]})}))
let scan=await get('scan',{method:"POST",body:JSON.stringify({url:"https://example.com"})})
console.log(Object.entries(scan).map(([k,v])=>[k,v.error,v.image?.length,v.requests,v.loaded]))
assert(scan.filtered.image&&scan.direct.image)
