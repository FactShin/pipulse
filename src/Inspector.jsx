import React,{useRef,useEffect,useState} from 'react'
import {ScanSearch,Globe2,Upload,LoaderCircle,Search,ChevronRight,X,ArrowUpRight,ShieldCheck} from 'lucide-react'
import {Panel,api,Empty} from './shared'

function parseHAR(text){
 const entries=JSON.parse(text)?.log?.entries
 if(!Array.isArray(entries))throw Error('Choose a valid HAR network recording.')
 const map={requests:{},loaded:{},slots:[]}
 for(const item of entries){
  let host;try{host=new URL(item.request.url).hostname}catch{continue}
  if(!host.includes('.')||!/[a-z]/.test(host))continue
  map.requests[host]=(map.requests[host]||0)+1
  if(item.response?.status>=200&&item.response?.status<400)map.loaded[host]=(map.loaded[host]||0)+1
 }
 return map
}
const likely=/doubleclick|googlesyndication|adservice|amazon-adsystem|adnxs|adroll|taboola|outbrain|criteo|adform|pubmatic|rubiconproject|openx\.|googletagmanager|google-analytics|analytics\.|adtech|adserver|(^|\.)ads?[0-9-]*\./i
export default function Inspector({config,go}){
 const [site,setSite]=useState(''),[data,set]=useState(null),[checking,searching]=useState(false),[busy,wait]=useState(false),[error,fail]=useState(''),[results,mark]=useState({}),[picture,zoom]=useState(null),[term,search]=useState(''),[only,filter]=useState(false)
 const cancel=useRef(null)
 useEffect(()=>()=>cancel.current?.abort(),[])
 const names=[...new Set(Object.keys(data?.direct?.requests||{}).concat(Object.keys(data?.filtered?.requests||{})))]
 const slotHosts=new Set([...(data?.filtered?.slots||[]),...(data?.direct?.slots||[])].map(s=>s.domain))
 const interesting=h=>slotHosts.has(h)||likely.test(h)||results[h]==='Block rule'
 const hosts=names.filter(h=>(!only||interesting(h))&&h.includes(term.toLowerCase())).sort((a,b)=>Number(interesting(b))-Number(interesting(a))||(data.direct.requests[b]||0)-(data.direct.requests[a]||0))
 useEffect(()=>{
  if(!data)return
  const c=new AbortController()
  ;(async()=>{searching(true);mark({})
   try{for(let i=0;i<names.length;i+=100){const v=await api('check',{domains:names.slice(i,i+100)},c.signal);mark(prev=>({...prev,...v}))}}
   catch(e){if(!c.signal.aborted)fail(e.message)}
   finally{if(!c.signal.aborted)searching(false)}
  })()
  return ()=>c.abort()
 },[data])
 async function compare(e){
  e.preventDefault();set(null);fail('');wait(true);filter(false);search('')
  cancel.current=new AbortController()
  try{set(await api('scan',{url:site},cancel.current.signal))}
  catch(e){if(e.name!=='AbortError')fail(e.message)}
  finally{wait(false)}
 }
 async function upload(e){
  const file=e.target.files?.[0];if(!file)return
  e.target.value='';fail('')
  try{if(file.size>50000000)throw Error('Choose a HAR smaller than 50 MB.')
   set({direct:parseHAR(await file.text()),har:true});filter(false);search('')
  }catch{fail('Choose a valid HAR file under 50 MB.')}
 }
 return <div className="inspector">
 <section className="card">
 <h2>{config.browser?'Compare a website':'Inspect a network recording'}</h2>
 {config.browser?<><p>Load a public HTTPS page twice in temporary browser profiles. One uses Pi-hole, the other uses Cloudflare DNS. Your network stays protected. Use public pages without private links or login tokens.</p>
 <form className="tools" onSubmit={compare}><label><Globe2/><input placeholder="example.com/article" type="text" required maxLength={2048} value={site} onChange={e=>setSite(e.target.value)} disabled={busy}/></label>
 {busy?<button type="button" className="secondary" onClick={()=>cancel.current.abort()}><X/>Cancel</button>:<button className="primary" type="submit"><ScanSearch/>Compare page</button>}</form></>:<p>For live comparisons, open PiPulse on the host with Chrome, Chromium or Edge installed. You can check a HAR recording from this device.</p>}
 {!busy&&<details open={!config.browser}><summary>Import a HAR file</summary><p>In your browser’s developer tools, open Network, reload a page, then export a sanitized HAR. PiPulse reads it here and sends only domain names to the dashboard host for list checks.</p><label className="secondary"><Upload/>Choose HAR<input type="file" accept=".har,.json" hidden onChange={upload}/></label></details>}
 {busy&&<Empty loading>Loading two views and looking for ad placements…</Empty>}
 {error&&<p className="rose">{error}</p>}
 </section>
 {data&&!data.har&&<div className="previews">{['filtered','direct'].map(k=>{
  let r=data[k],title=k==='filtered'?'With Pi-hole':'Without Pi-hole'
  return <section className="card" key={k}><div className="row"><h2>{title}</h2><span>{r.slots?.length||0} possible slots</span></div>
  {r.error?<Empty>{r.error}</Empty>:<><button className="shot" title="Enlarge capture" onClick={()=>zoom({title,image:r.image})}><img alt={title} src={'data:image/png;base64,'+r.image}/></button>
  {!!r.slots?.length&&<details open><summary>Suspected ad placements</summary>{r.slots.map((s,i)=><p key={i}>#{i+1} · {s.label} {s.domain&&' — '+s.domain}</p>)}</details>}</>}</section>
 })}</div>}
 {data&&<section className="card"><div className="row"><h2>Request sources · {names.length}</h2>{checking&&<LoaderCircle className="spin"/>}</div>
 <p>Counts show successful responses out of attempted requests. Select a domain to check your live query log. List matches can vary by client and CNAME. A missing response alone doesn’t prove blocking.</p>
 <div className="tools"><label><Search/><input value={term} placeholder="Filter sources" onChange={e=>search(e.target.value)}/></label><button className="secondary" aria-pressed={only} onClick={()=>filter(!only)}>Ad &amp; block signals</button></div>
 <div className="source head"><span>Domain</span>{!data.har&&<span>Pi-hole</span>}<span>{data.har?'HAR':'Direct'}</span><span>List check</span></div>
 {hosts.map(h=><button className="source tablerow" key={h} onClick={()=>go('log',{domain:h})}><span>{h}{interesting(h)&&<small>{slotHosts.has(h)?'Ad slot source':likely.test(h)?'Possible ad or tracker':'Listed domain'}</small>}</span>
 {[data.filtered,data.direct].filter(Boolean).map((r,i)=><span key={i}>{r.requests[h]?(r.loaded[h]||0)+' / '+r.requests[h]:'—'}</span>)}<span className={results[h]==='Block rule'?'rose':interesting(h)?'gold':''}>{results[h]||(checking?'Checking':'Unknown')}</span></button>)}
 {!hosts.length&&<Empty>No matching sources</Empty>}
 </section>}
 <section className="card"><h2>Reading the results</h2><p>Pink boxes flag likely ad containers in the first 1,800 pixels. Check each screenshot for visible ads and compare sources. A suspected ad source that loaded with Pi-hole and has no matching rule is worth investigating.</p><p>These are clues. Consent screens, rotating ads, lazy loading, first-party ads and sites that reject automated browsers can change what appears. This test covers HTTPS over IPv4. It never edits your lists.</p></section>
 {picture&&<Panel wide title={picture.title} close={()=>zoom(null)}><img className="fullshot" alt={picture.title} src={'data:image/png;base64,'+picture.image}/></Panel>}
 </div>
}
