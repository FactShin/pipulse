import React,{useEffect,useState,useRef,useId} from 'react'
import {Activity,ShieldBan,Percent,MonitorSmartphone,ChevronRight,ArrowUpRight,ShieldCheck,Cpu,Clock3,Thermometer,Database,MemoryStick,Globe2,ChartNoAxesColumn,Radio,ShieldOff,ChartPie,Monitor,Network,ArrowRight} from 'lucide-react'
import {fmt,colors,when,duration,Empty,clientsOf,usePref} from './shared'

function line(points){
 return points.map(([x,y],i)=>{
  if(!i)return 'M'+x+' '+y
  let [px,py]=points[i-1],gap=(x-px)*.38
  return 'C'+(px+gap)+' '+py+' '+(x-gap)+' '+y+' '+x+' '+y
 }).join(' ')
}
function Spark({series}){
 let id='s'+useId().replace(/\W/g,''),max=Math.max(1,...series),min=Math.min(0,...series)
 let p=line(series.map((v,i)=>[i*120/Math.max(series.length-1,1),42-(v-min)*36/(max-min)]))
 return <svg className="spark" viewBox="0 0 120 50" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id={id} x2="0" y2="1"><stop stopColor="currentColor" stopOpacity=".32"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/></linearGradient></defs>
 <path d={p+' L120 50 L0 50Z'} fill={'url(#'+id+')'}/><path d={p} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"/></svg>
}
export function Metrics({d,open}){
 let q=d.summary.queries,b=(d.minutes?.slice(-31,-1)||d.history?.history?.slice(-30)||[]),c=d.summary.clients
 return <div className="metrics">{[
 [Activity,'Total queries',fmt(q.total),'violet',b.map(x=>x.total),'log','All DNS requests'],
 [ShieldBan,'Queries blocked',fmt(q.blocked),'rose',b.map(x=>x.blocked),'blocked','Pi-hole blocked queries'],
 [Percent,'Block rate',q.percent_blocked?.toFixed(1)+'%','gold',b.map(x=>x.total?x.blocked/x.total:0),'rate','Blocked queries as a share of total queries'],
 [MonitorSmartphone,'Active clients',fmt(c?.active),'mint',d.minutes?b.map(x=>x.clients):[],'clients','Clients seen by Pi-hole']
 ].map(([Icon,name,v,t,series,target,help])=><button key={name} className={'card metric '+t} onClick={()=>open(target)} title={help+' over 24 hours. Trend shows '+(d.minutes?'the last 30 full minutes.':'the latest available intervals.')}>
 <span className="metriclabel"><i><Icon size={19}/></i>{name}</span><span className="stat">{v}</span>{series.length>1&&<Spark series={series}/>}</button>)}</div>
}
function ceiling(n){
 const k=10**Math.floor(Math.log10(n||1))
 return Math.max(4,Math.ceil((n*1.04)/(k*.5))*k*.5)
}
export function Traffic({d}){
 const [range,setRange]=usePref('period',1), [point,setPoint]=useState(null),[show,setShow]=useState([true,true])
 const [size,setSize]=useState([660,200]), ref=useRef(null)
 useEffect(()=>{let o=new ResizeObserver(([e])=>setSize([e.contentRect.width,e.contentRect.height]));o.observe(ref.current);return ()=>o.disconnect()},[])
 const fine=range===1&&d.minutes?.length
 const series=fine?d.minutes.slice(0,-1):(d.history?.history||[]).slice(-range*6)
 const [w,h]=size, left=w<400?31:42, right=w-9,top=9,bottom=h-26,H=bottom-top
 const max=ceiling(Math.max(1,...series.map(x=>show[0]?x.total:x.blocked)))
 const steps=w>540?6:w>330?4:3
 const x=i=>left+(right-left)*i/Math.max(1,series.length-1),y=v=>bottom-H*v/max
 const lines=['total','blocked'],grad=['#9569ff','#ff698d'],i=point==null?null:Math.min(series.length-1,point), selected=series[i]
 const hover=e=>{let x0=e.clientX-ref.current.getBoundingClientRect().left;setPoint(Math.min(series.length-1,Math.max(0,Math.round((x0-left)/(right-left)*(series.length-1)))))}
 return <section className="card traffic">
 <div className="row"><h2>DNS traffic</h2><div className="segment">{[1,3,6,24].map(n=><button key={n} aria-pressed={range===n} onClick={()=>{setRange(n);setPoint(null)}}>{n}h</button>)}</div></div>
 <div className="legend">{['Total queries','Blocked'].map((name,j)=><button key={name} aria-pressed={show[j]} onClick={()=>setShow(old=>old[1-j]?old.map((v,k)=>k===j?!v:v):[true,true])}><b style={{background:grad[j]}}/>{name}</button>)}<span>Per {fine?'minute':'10 min'}</span></div>
 <div className="plot" ref={ref} onPointerMove={hover} onPointerDown={hover} onPointerLeave={()=>setPoint(null)} onBlur={()=>setPoint(null)} tabIndex={0} aria-label="DNS traffic. Use left and right arrows for values." onKeyDown={e=>{if(e.key==='Escape')setPoint(null);if(e.key.startsWith('Arrow')){e.preventDefault();setPoint(Math.max(0,Math.min(series.length-1,(i??series.length-1)+(e.key==='ArrowLeft'?-1:1))))}}}>
 {series.length?<svg width="100%" height="100%" role="img" aria-label={'Queries per '+(fine?'minute':'10 minutes')+' in the past '+range+' hours'}>
 <defs>{grad.map((c,j)=><linearGradient key={c} id={'g'+j} x2="0" y2="1"><stop stopColor={c} stopOpacity={j?.34:.39}/><stop offset="1" stopColor={c} stopOpacity=".015"/></linearGradient>)}</defs>
 {Array.from({length:5},(_,j)=>{let yy=top+H*j/4;return <g key={j}><line x1={left} x2={right} y1={yy} y2={yy} stroke="#2b2e40" strokeDasharray={j===4?'':'4 5'}/><text x={left-11} y={yy+4} textAnchor="end">{fmt(Math.round(max*(4-j)/4))}</text></g>})}
 {Array.from({length:steps+1},(_,j)=>{const k=Math.round((series.length-1)*j/steps);return <text key={j} x={x(k)} y={h-3} textAnchor={j===steps?'end':j?'middle':'start'}>{when(series[k].timestamp).replace(/ [AP]M/,'')}</text>})}
 {lines.map((key,j)=>{if(!show[j])return null;let p=line(series.map((a,i)=>[x(i),y(a[key])]))
 return <g key={key}><path d={p+' L'+right+' '+bottom+' L'+left+' '+bottom+' Z'} fill={'url(#g'+j+')'}/><path d={p} fill="none" stroke={grad[j]} strokeWidth="2.35" strokeLinecap="round" strokeLinejoin="round"/></g>})}
 {selected&&<g><line x1={x(i)} x2={x(i)} y1={0} y2={bottom} stroke="#9c92bb" strokeDasharray="4 3"/>{lines.map((key,j)=>show[j]&&<circle key={key} cx={x(i)} cy={y(selected[key])} r="5" stroke="#181823" strokeWidth="2" fill={grad[j]}/>)}</g>}</svg>:<Empty>No traffic history available</Empty>}
 {selected&&<div className="tooltip" role="status" style={{left:Math.min(w-146,Math.max(0,x(i)+(x(i)>w*.58?-155:14)))}}><strong>{when(selected.timestamp)}</strong><div>Total <b>{fmt(selected.total)}</b></div><div>Blocked <b>{fmt(selected.blocked)}</b></div></div>}
 </div></section>
}

export function Health({d,open}){
 const sys=d.system?.system,temp=d.sensors?.sensors,enabled=d.dns?.blocking==='enabled',url=new URL(d.host)
 return <section className="card health">
 <div className="row"><h2>Pi-hole status</h2><button onClick={()=>open('system')} className="link" title="System details">Details <ChevronRight size={15}/></button></div>
 <div className="statusbody"><img src="/server.svg" alt=""/><div className="state"><strong className={enabled?'mint':'rose'}>{enabled?<ShieldCheck/>:<ShieldOff/>}{enabled?'Blocking active':d.dns?.blocking==='disabled'?'Blocking off':'Status unknown'}</strong>
 <a href={d.host+'/admin/'} target="_blank" rel="noreferrer" title="Open Pi-hole admin">{url.hostname}<ArrowUpRight size={14}/></a>
 <span>Pi-hole {d.version?.version?.core?.local?.version||'v6'}</span></div></div>
 <div className="vitals">{[[Clock3,'Uptime',duration(sys?.uptime)],[Thermometer,'CPU temp',temp?.cpu_temp==null?'—':Math.round(temp.cpu_temp)+'°'+temp.unit],[MemoryStick,'Memory',sys?.memory?.ram?Math.round(sys.memory.ram['%used'])+'%':'—']].map(([I,label,value])=><div key={label}><span><I size={15}/>{label}</span><b>{value}</b></div>)}</div>
 </section>
}
export function Tops({d,aliases,open,clients=false}){
 const data=clients?clientsOf(d,aliases):d.domains?.domains||[],Icon=clients?Monitor:Globe2
 return <section className={'card tops '+(clients?'violet':'rose')}><div className="row"><h2>{clients?'Top clients':'Top blocked domains'}</h2><button className="link" onClick={()=>open(clients?'clients':'domains')}>View all <ChevronRight size={15}/></button></div>
 <div className="bars">{data.slice(0,5).map(row=><button key={row.domain||row.ip} className="bar" onClick={()=>open(clients?'client':'domain',row)} title={row.label||row.domain}><Icon size={16}/><span>{row.domain||row.label}</span><i><b style={{width:(row.count/(data[0]?.count||1)*100)+'%'}}/></i><strong>{fmt(row.count)}</strong></button>)}{!data.length&&<Empty>No records available</Empty>}</div></section>
}
export function Types({d,open}){
 let all=Object.entries(d.summary.queries.types||{}).sort((a,b)=>b[1]-a[1]).filter(e=>e[1])
 let types=all.slice(0,4),other=all.slice(4).reduce((n,e)=>n+e[1],0)
 if(other)types.push(['Other',other])
 let pos=0,total=types.reduce((n,e)=>n+e[1],0)||1
 const [hover,set]=useState(null)
 return <section className="card types"><div className="row"><h2>Query types</h2><button aria-label="All query types" className="link" onClick={()=>open('types')}>Details <ChevronRight size={15}/></button></div>
 <div className="pie" onMouseLeave={()=>set(null)}><button className="ring" title="All query types" onClick={()=>open('types')}><svg viewBox="0 0 120 120">{types.map(([k,n],i)=>{let pct=100*n/total,offset=-pos;pos+=pct;return <circle key={k} cx="60" cy="60" r="50" pathLength="100" fill="none" stroke={colors[i]} strokeWidth={hover===i?16:12} strokeDasharray={Math.max(.25,pct-.7)+' 100'} strokeDashoffset={offset} onMouseOver={()=>set(i)}/>})}</svg><span><b>{fmt(hover==null?d.summary.queries.total:types[hover]?.[1])}</b>{hover==null?'Queries':types[hover]?.[0]}</span></button>
 <div className="keys">{types.map(([k,n],i)=><button key={k} onMouseEnter={()=>set(i)} onFocus={()=>set(i)} onBlur={()=>set(null)} onClick={()=>set(hover===i?null:i)}><b style={{background:colors[i]}}/>{k}<strong>{(100*n/total).toFixed(1)}%</strong></button>)}</div></div></section>
}
