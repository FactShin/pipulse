import React,{useEffect,useState,useCallback,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {Activity,LayoutDashboard,ScrollText,MonitorSmartphone,ScanSearch,Clock3,RefreshCw,Settings,Maximize,Minimize,ChevronRight,ArrowLeft,ArrowRight,Monitor,Search,ShieldCheck,ExternalLink,Pause,Play,ShieldBan,Pencil,Copy,Check,Hourglass,WifiOff,EyeOff,LoaderCircle,TabletSmartphone,ArrowUpRight} from 'lucide-react'
import QRCode from 'qrcode'
import {api,Button,Field,Empty,Panel,fmt,when,duration,clientsOf,usePref} from './shared'
import {Metrics,Traffic,Health,Tops,Types} from './charts'
import Inspector from './Inspector'
import './style.css'
import './sizes.css'

const nav=[['overview',LayoutDashboard,'Overview'],['log',ScrollText,'Query log'],['clients',MonitorSmartphone,'Clients'],['inspect',ScanSearch,'Ad inspector']]
const getPage=()=>nav.find(n=>location.hash==='#'+n[0])?.[0]||'overview'
function Header({page,go,offline,d,open,reload,pending,kiosk,toggle}){
 return <header><div className="wrap">
 <button className="brand" onClick={()=>go('overview')}><img alt="" src="/mark.svg"/>PiPulse</button>
 {!kiosk&&<nav>{nav.map(([name,Icon,label])=><button key={name} aria-current={page===name?'page':undefined} onClick={()=>go(name)}><Icon size={17}/>{label}</button>)}</nav>}
 <div className="actions">
 {kiosk&&<b className="kclock">{when(Date.now()/1000)}</b>}
 <span title={d?'Last updated '+when(d.updated,true):undefined} className={'live '+(offline?'rose':d?'mint':'gold')}><i/>{offline?'Offline':d?'Live':'Syncing'}</span>
 <span className="divider"/>
 <Button label="Refresh" icon={RefreshCw} className={pending?'pending':''} onClick={reload}/>
 {kiosk?<Button label="Exit display mode" icon={Minimize} onClick={toggle}/>:<Button label="Settings" icon={Settings} onClick={()=>open('settings')}/>}
 </div></div></header>
}
function SettingsBody({config,cfg,interval,period,change}){
 const [links,setLinks]=useState(config.links||[]),[chosen,choose]=useState(''),[qr,setQR]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[copied,copy]=useState(false)
 const link=links.find(l=>l===chosen)||links.find(l=>!l.includes('//100.')&&!l.includes('//172.'))||links[0]
 useEffect(()=>{if(link)QRCode.toDataURL(link,{width:215,margin:2}).then(setQR)},[link])
 async function share(){
  setBusy(true);setError('');try{let data=await api('share',{enable:!links.length});setLinks(data.links);cfg({...config,...data});copy(false)}catch(e){setError(e.message)}finally{setBusy(false)}
 }
 return <><p>PiPulse reads Pi-hole v6. Changes here only affect the dashboard.</p>
 <Field label="Pi-hole host"><a className="link" href={config.host+'/admin/'} target="_blank" rel="noreferrer">{config.host} <ExternalLink size={14}/></a></Field>
 <Field label="Refresh every"><select value={interval} onChange={e=>period(+e.target.value)}>{[10,20,30,60].map(i=><option key={i} value={i}>{i} seconds</option>)}</select></Field>
 <Field label="Display brightness"><select value={change[0]} onChange={e=>change[1](+e.target.value)}><option value="1">Normal</option><option value=".65">Dim</option><option value=".35">Night</option></select></Field>
 <h3><TabletSmartphone size={19}/> Phone &amp; tablet access</h3>
 {config.local?<><p>{links.length?'Scan on a trusted device or copy the private link. Anyone with this link can see DNS history.':'Enable read-only access over your private network. Use only on trusted Wi-Fi or Tailscale. Local HTTP is unencrypted.'} {config.persistent?'Pairing is configured at startup.':'Sharing ends when PiPulse restarts.'}</p>
 {links.length>0&&<div className="pair">{links.length>1&&<select aria-label="Host network" value={link} onChange={e=>{choose(e.target.value);copy(false)}}>{links.map(v=><option key={v} value={v}>{v.split('#')[0]}</option>)}</select>}<img alt="Scan this QR code to pair" src={qr}/><button className="secondary" onClick={async()=>{try{await navigator.clipboard.writeText(link);copy(true)}catch{setError('Use the QR code above.')}}}>{copied?<Check/>:<Copy/>}{copied?'Copied':'Copy pairing link'}</button><p>Open the link on your phone, then choose Add to Home Screen in your browser.</p></div>}
 <button className={links.length?'secondary rose':'primary'} onClick={share} disabled={busy}>{links.length?'Disconnect all devices':'Enable sharing'}</button>
 </>:<p>This device is paired. Use Add to Home Screen in your browser for quick access.</p>}
 {error&&<p className="rose">{error}</p>}
 <p className="note">Display mode requests a screen wake lock where supported. For continuous use, set the device to stay awake while powered.</p></>
}
function ClientList({d,aliases,open}){
 const [term,search]=useState(''),[sort,order]=useState('count')
 const rows=clientsOf(d,aliases).filter(c=>(c.ip+' '+c.label).toLowerCase().includes(term.toLowerCase())).sort((a,b)=>sort==='rate'?b.blocked/b.count-a.blocked/a.count:b[sort]-a[sort])
 return <section className="card tablecard"><div className="tools"><label><Search/><input placeholder="Search clients or addresses" value={term} onChange={e=>search(e.target.value)}/></label>
 <select aria-label="Sort clients" value={sort} onChange={e=>order(e.target.value)}><option value="count">Most queries</option><option value="blocked">Most blocked</option><option value="rate">Highest block rate</option></select></div>
 <div className="clientrow head"><span>Client</span><span>Queries</span><span>Blocked</span><span>Block rate</span><span/></div>
 {rows.map(c=><button className="clientrow tablerow" key={c.ip} onClick={()=>open('client',c)}><span><Monitor size={17}/><span>{c.label}{c.label!==c.ip&&<small>{c.ip}</small>}</span></span><strong>{fmt(c.count)}</strong><span className="rose">{fmt(c.blocked)}</span><span>{c.blocked==null?'—':(100*c.blocked/(c.count||1)).toFixed(1)+'%'}</span><ChevronRight size={16}/></button>)}
 {!rows.length&&<Empty>No matching clients</Empty>}</section>
}
function QueryLog({d,aliases,open,initial={},preview=false,go}){
 const [term,setTerm]=useState(initial.domain||''),[client,select]=useState(initial.client||''),[filter,setFilter]=useState(initial.filter||''),[start,offset]=useState(0),[until,pause]=useState(0),[log,update]=useState(null),[error,fail]=useState('')
 const stamp=until||d.updated
 useEffect(()=>{const c=new AbortController()
 const t=setTimeout(()=>api('log?'+new URLSearchParams({domain:term,client,filter,start,until}),null,c.signal).then(v=>{update(v);fail('')}).catch(e=>{if(!c.signal.aborted)fail(e.message)}),180)
 return ()=>{c.abort();clearTimeout(t)}},[term,client,filter,start,until,stamp])
 const rows=log?.queries?.slice(0,preview?6:50)||[]
 return <section className="card tablecard">
 {preview?<div className="row"><h2>Recent queries</h2><button className="link" onClick={()=>go('log')}>View query log <ChevronRight size={15}/></button></div>:
 <div className="tools"><label><Search/><input aria-label="Search domain" placeholder="Search domains" value={term} onChange={e=>{setTerm(e.target.value);offset(0)}}/></label>
 <select aria-label="Client" value={client} onChange={e=>{select(e.target.value);offset(0)}}><option value="">All clients</option>{clientsOf(d,aliases).map(c=><option value={c.ip} key={c.ip}>{c.label}</option>)}</select>
 <select aria-label="Query outcome" value={filter} onChange={e=>{setFilter(e.target.value);offset(0)}}><option value="">All outcomes</option><option value="blocked">Blocked</option><option value="cached">Cached</option><option value="forwarded">Forwarded</option></select>
 <button className="secondary" onClick={()=>{pause(until?0:Math.floor(Date.now()/1000));offset(0)}}>{until?<Play/>:<Pause/>}{until?'Resume':'Pause'}</button>
 </div>}
 <div className="queryrow head"><span>Time</span><span>Domain</span><span>Type</span><span>Client</span><span>Outcome</span><span>Response</span></div>
 {error?<Empty>{error}</Empty>:rows.length?rows.map(q=><button className="queryrow tablerow" key={q.id} onClick={()=>open('query',q)}><span>{when(q.time,true)}</span><span title={q.domain}>{q.domain}</span><span>{q.type}</span><span>{aliases[q.client.ip]||q.client.name||q.client.ip}</span><span><b className={'tag '+(q.blocked?'rose':q.status.startsWith('CACHE')?'violet':q.status==='FORWARDED'?'mint':'neutral')}>{q.blocked?'Blocked':q.status.startsWith('CACHE')?'Cached':q.status.replaceAll('_',' ').toLowerCase()}</b></span><span>{(q.reply.time*1000).toFixed(1)} ms</span></button>):<Empty loading={!log}>{log?'No matching queries':'Reading query log'}</Empty>}
 {!preview&&log&&<div className="paginate"><span>{fmt(rows.length?start+1:0)}–{fmt(start+rows.length)} of {fmt(log.recordsFiltered)}</span><Button label="Previous page" icon={ArrowLeft} disabled={!start} onClick={()=>offset(Math.max(0,start-50))}/><Button label="Next page" icon={ArrowRight} disabled={start+50>=log.recordsFiltered} onClick={()=>{if(!until)pause(Math.floor(Date.now()/1000));offset(start+50)}}/></div>}
 </section>
}
function Details({modal,close,d,open,go,aliases,saveAliases,settings}){
 let {type,value:v}=modal,q=d?.summary.queries,sys=d?.system?.system
 const [mode,set]=useState('domains'),[name,rename]=useState(aliases[v?.ip]||''),[result,check]=useState(null)
 const domain=v?.domain
 useEffect(()=>{if(type==='query'||type==='domain'){api('check',{domains:[domain]}).then(r=>check(r[domain]||'Unknown')).catch(()=>check('Unknown'))}},[type,domain])
 let titles={settings:'Settings',client:'Client details',domains:'Top domains',domain:'Domain details',query:'Query details',types:'Query types',rate:'Blocking breakdown',system:'System details'}
 return <Panel close={close} title={titles[type]}>
 {type==='settings'&&<SettingsBody {...settings}/>}
 {type==='rate'&&<><p>Of {fmt(q.total)} DNS requests received in the last 24 hours, Pi-hole blocked {fmt(q.blocked)} ({q.percent_blocked.toFixed(2)}%).</p>
 {Object.entries(q.status).filter(([key,n])=>n&&/^(GRAVITY|REGEX|DENYLIST|SPECIAL_DOMAIN|EXTERNAL_BLOCKED)/.test(key)).map(([k,n])=><Field key={k} label={k.toLowerCase().replaceAll('_',' ')}>{fmt(n)}</Field>)}
 <button className="primary" onClick={()=>go('log',{filter:'blocked'})}>See blocked queries <ArrowRight/></button></>}
 {type==='types'&&<><p>All DNS record types requested over the last 24 hours.</p>{Object.entries(q.types).filter(e=>e[1]).sort((a,b)=>b[1]-a[1]).map(([k,n])=><Field key={k} label={k}>{fmt(n)} · {(100*n/q.total).toFixed(1)}%</Field>)}</>}
 {type==='system'&&<><p>{d.host} · Pi-hole {d.version?.version?.core?.local?.version}</p>
 <Field label="Uptime">{duration(sys?.uptime)}</Field><Field label="CPU usage">{sys?.cpu?.['%cpu']??'—'}%</Field><Field label="Queries per second">{q.frequency?.toFixed(2)}</Field><Field label="Domains on blocklist">{fmt(d.summary.gravity?.domains_being_blocked)}</Field>
 <Field label="Last list update">{d.summary.gravity?.last_update?new Date(d.summary.gravity.last_update*1000).toLocaleString():'—'}</Field>
 <h3>Query routing</h3>{d.upstreams?.upstreams.map(u=><Field key={u.ip+u.port} label={u.name||u.ip}>{fmt(u.count)}</Field>)}<a className="primary" href={d.host+'/admin/'} target="_blank" rel="noreferrer">Open Pi-hole <ArrowUpRight/></a></>}
 {type==='domains'&&<><div className="segment"><button aria-pressed={mode==='domains'} onClick={()=>set('domains')}>Blocked</button><button aria-pressed={mode==='allowed'} onClick={()=>set('allowed')}>Permitted</button></div>
 <p>Top 50 domains over the last 24 hours</p>
 {d[mode]?.domains.map(r=><button key={r.domain} className="domainrow" onClick={()=>open('domain',r)}><span>{r.domain}</span>{fmt(r.count)} <ChevronRight size={14}/></button>)}</>}
 {type==='client'&&<><h3>{v.name||v.ip}</h3><Field label="IP address">{v.ip}</Field><Field label="Total queries">{fmt(v.count)}</Field><Field label="Blocked">{fmt(v.blocked)}</Field>
 <h3>Local nickname</h3><form className="tools" onSubmit={e=>{e.preventDefault();saveAliases({...aliases,[v.ip]:name.trim()});close()}}><label><Pencil/><input placeholder="e.g. Living room TV" maxLength="38" value={name} onChange={e=>rename(e.target.value)}/></label><button className="secondary">Save</button></form><p>Saved on this browser only.</p>
 <button className="primary" onClick={()=>go('log',{client:v.ip})}>View client queries <ArrowRight/></button></>}
 {(type==='domain'||type==='query')&&<><h3>{domain}</h3>
 {type==='query'?<><Field label="Time">{new Date(v.time*1000).toLocaleString()}</Field><Field label="Client">{v.client.name||v.client.ip}</Field><Field label="Type">{v.type}</Field><Field label="Status">{v.status}</Field><Field label="Reply">{v.reply.type} · {(v.reply.time*1000).toFixed(2)} ms</Field>{v.upstream&&<Field label="Upstream">{v.upstream}</Field>}{v.cname&&<Field label="CNAME">{v.cname}</Field>}</>:<Field label="Requests in ranking">{fmt(v.count)}</Field>}
 <Field label="Pi-hole list search">{result||'Checking…'}</Field>
 <p>Group rules and CNAMEs can change the result for individual clients.</p>
 <button className="primary" onClick={()=>go('log',{domain})}>Find related queries <ArrowRight/></button></>}
 </Panel>
}

function App(){
 const [page,setPage]=useState(getPage),[kiosk,setKiosk]=useState(new URLSearchParams(location.search).has('display'))
 const [period,setPeriod]=usePref('refresh',10),brightness=usePref('brightness',1),[aliases,saveAliases]=usePref('aliases',{})
 const [d,data]=useState(null),[error,fail]=useState(''),[pending,wait]=useState(false),[config,cfg]=useState({}),[modal,show]=useState(null),[initial,params]=useState({})
 const lock=useRef(false)
 const reload=useCallback(async()=>{
  if(lock.current)return
  lock.current=true;wait(true)
  try{
   if(location.hash.startsWith('#pair=')){await api('pair',{key:location.hash.slice(6)});history.replaceState({},'',location.pathname)}
   const [settings,dash]=await Promise.all([api('settings'),api('dashboard')])
   cfg(settings);data(dash);fail('')
  }catch(e){fail(e.message==='Failed to fetch'?'Connection lost. Waiting for PiPulse…':e.message)}
  finally{lock.current=false;wait(false)}
 },[])
 useEffect(()=>{reload();let tick=setInterval(reload,period*1000);window.addEventListener('online',reload);return ()=>{clearInterval(tick);window.removeEventListener('online',reload)}},[period,reload])
 useEffect(()=>{const change=()=>{setPage(getPage());show(null);params({})};window.addEventListener('popstate',change);return ()=>window.removeEventListener('popstate',change)},[])
 useEffect(()=>{
  if(!kiosk)return
  let wake,alive=true
  async function request(){if(document.visibilityState==='visible'){reload();try{wake=await navigator.wakeLock?.request('screen');if(!alive)wake?.release()}catch{}}}
  request();document.addEventListener('visibilitychange',request)
  const key=e=>{if(e.key==='Escape')toggle()}
  window.addEventListener('keydown',key)
  return ()=>{alive=false;wake?.release();document.removeEventListener('visibilitychange',request);window.removeEventListener('keydown',key)}
 },[kiosk])
 function toggle(){
  if(kiosk){if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});history.replaceState({},'','/')}
  else{document.documentElement.requestFullscreen?.().catch(()=>{});history.replaceState({},'','/?display')}
  setKiosk(!kiosk);setPage('overview');show(null);window.scrollTo(0,0)
 }
 function go(p,opts={}){show(null);setPage(p);params(opts);if(!kiosk)history.pushState({},'','#'+p);window.scrollTo(0,0)}
 function open(type,value){
  if(kiosk)toggle()
  if(type==='blocked')go('log',{filter:'blocked'})
  else if(['clients','log'].includes(type))go(type)
  else show({type,value})
 }
 const shared={d,aliases,open,go}
 return <div className={kiosk?'app kiosk':'app'} style={{'--brightness':kiosk?brightness[0]:1}}>
 <Header {...{page,go,d,open,reload,pending,kiosk,toggle,offline:error}}/>
 <main className="wrap">
 {!kiosk&&<div className="title"><h1>{{overview:'Network overview',log:'Query log',clients:'Clients',inspect:'Ad inspector'}[page]}</h1>
 {page!=='inspect'&&<span><Clock3 size={15}/>Last 24 hours</span>}
 {page==='overview'&&<button className="secondary" onClick={toggle}><Maximize/>Display mode</button>}</div>}
 {error&&<div className="alert"><WifiOff/>{error} {d&&'Last update '+when(d.updated,true)} <button className="link" onClick={reload}>Retry</button></div>}
 {!d&&!error&&<Empty loading>Connecting to Pi-hole…</Empty>}
 {d&&page==='overview'&&<>
 <Metrics {...shared}/>
 <div className="middle"><Traffic d={d}/><Health d={d} open={open}/></div>
 {!kiosk&&<><div className="lower"><Tops {...shared}/><Tops {...shared} clients/><Types {...shared}/></div><QueryLog {...shared} preview/></>}
 </>}
 {d&&page==='log'&&<QueryLog {...shared} key={JSON.stringify(initial)} initial={initial}/>}
 {d&&page==='clients'&&<ClientList {...shared}/>}
 {d&&page==='inspect'&&<Inspector config={config} go={go}/>}
 {d&&!kiosk&&<footer><span>PiPulse · Pi-hole {d.version?.version?.core?.local?.version}</span><span>{d.missing?.length?'Unavailable data · '+d.missing.join(', '):'Updated '+when(d.updated,true)+' · Every '+period+'s'}</span></footer>}
 </main>
 {modal&&<Details key={modal.type} {...shared} {...{modal,close:()=>show(null),saveAliases,settings:{config,cfg,interval:period,period:setPeriod,change:brightness}}}/>}
 </div>
}
createRoot(document.getElementById('root')).render(<App/>)
