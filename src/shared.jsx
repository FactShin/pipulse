import React,{useEffect,useState} from 'react'
import {X,LoaderCircle} from 'lucide-react'

export const fmt=v=>v==null?'—':new Intl.NumberFormat('en-US').format(v)
export const when=(t,second=false)=>new Date(t*1000).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',second:second?'2-digit':undefined})
export const duration=t=>t==null?'—':(t>=86400?Math.floor(t/86400)+'d ':'')+(Math.floor(t/3600)%24)+'h '+(Math.floor(t/60)%60)+'m'
export const colors=['#ab8aff','#59dace','#ffb85a','#6eabff','#fa779e','#778099']
export async function api(route,body,signal){
 const res=await fetch('/api/'+route,{headers:{'X-PiPulse':'1','Content-Type':'application/json'},method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,signal})
 const result=await res.json()
 if(!res.ok)throw new Error(result.error||'PiPulse could not load the data.')
 return result
}
export function usePref(key,def){
 const [v,set]=useState(()=>{try{return JSON.parse(localStorage['pp.'+key])??def}catch{return def}})
 useEffect(()=>{try{localStorage['pp.'+key]=JSON.stringify(v)}catch{}},[key,v])
 return [v,set]
}
export function Button({icon:I,label,className='',...props}){return <button title={label} aria-label={label} className={'icon '+className} {...props}><I size={19}/></button>}
export function Empty({children,loading}){return <div className="empty">{loading&&<LoaderCircle className="spin"/>}{children}</div>}
export function Panel({title,close,children,wide=false}){
 const ref=React.useRef(null)
 useEffect(()=>{let el=ref.current;el.showModal();return ()=>el.close()},[])
 return <dialog className={wide?'wide':''} ref={ref} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===ref.current)close()}} aria-label={title}>
 <section><div className="row"><h2>{title}</h2><Button label="Close" icon={X} onClick={close}/></div>{children}</section></dialog>
}
export function clientsOf(d,aliases){
 let denied=Object.fromEntries((d?.denied?.clients||[]).map(c=>[c.ip,c.count]))
 return (d?.clients?.clients||[]).map(c=>({...c,label:aliases[c.ip]||c.name||c.ip,blocked:d.denied?(denied[c.ip]||0):null}))
}
export function Field({label,children}){return <div className="field"><span>{label}</span><strong>{children}</strong></div>}
