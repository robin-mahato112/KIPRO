'use client';
import { useEffect,useState,type FormEvent } from 'react';
import { Bot,ArrowRight,LoaderCircle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

type Brief={pendingAccess:number;pendingLeave:{name:string}[];pendingTimesheets:{name:string;status:string}[];openShifts:{station:string}[];workingNow:{name:string;onBreak:boolean}[]};
const names=(items:{name:string}[])=>items.length?items.slice(0,4).map(x=>x.name).join(', ')+(items.length>4?` +${items.length-4} more`:''):'none';

export default function ManagerAssistant({onNavigate,teamAccess}:{onNavigate:(view:string)=>void;teamAccess:boolean}){
 const [brief,setBrief]=useState<Brief|null>(null),[query,setQuery]=useState(''),[answer,setAnswer]=useState('Ask about leave, timesheets, open shifts, staff access, or who is working.'),[busy,setBusy]=useState(true);
 useEffect(()=>{fetch('/api/manager-brief',{cache:'no-store'}).then(async r=>{if(!r.ok)throw new Error();setBrief(await r.json() as Brief);}).catch(()=>setAnswer('The live manager brief is unavailable. Refresh and try again.')).finally(()=>setBusy(false));},[]);
 const ask=(e:FormEvent)=>{e.preventDefault();if(!brief||!query.trim())return;const q=query.toLowerCase();
  if(q.includes('leave'))setAnswer(`${brief.pendingLeave.length} leave request${brief.pendingLeave.length===1?'':'s'} waiting: ${names(brief.pendingLeave)}.`);
  else if(q.includes('timesheet')||q.includes('hours'))setAnswer(`${brief.pendingTimesheets.length} timesheet${brief.pendingTimesheets.length===1?'':'s'} need review: ${names(brief.pendingTimesheets)}.`);
  else if(q.includes('open')||q.includes('unfilled')||q.includes('gap'))setAnswer(`${brief.openShifts.length} upcoming open shift${brief.openShifts.length===1?'':'s'}${brief.openShifts.length?` across ${[...new Set(brief.openShifts.map(x=>x.station))].join(', ')}`:''}.`);
  else if(q.includes('working')||q.includes('clock'))setAnswer(`${brief.workingNow.length} people clocked in: ${names(brief.workingNow)}.`);
  else if(q.includes('access')||q.includes('approve')||q.includes('sign'))setAnswer(`${brief.pendingAccess} account${brief.pendingAccess===1?' is':'s are'} waiting for manager approval.`);
  else setAnswer('Try “leave requests”, “timesheets to approve”, “open shifts”, “who is working”, or “staff access”.');
 };
 const shortcuts=[['Leave',brief?.pendingLeave.length??0,'roster'],['Timesheets',brief?.pendingTimesheets.length??0,'roster'],['Open shifts',brief?.openShifts.length??0,'roster'],...(teamAccess?[['Access',brief?.pendingAccess??0,'team'] as const]:[])] as const;
 return <section className="manager-assistant" aria-label="Manager assistant"><div className="assistant-title"><Bot/><div><strong>Ask KIPRO</strong><span>Live, read-only venue brief</span></div></div><form onSubmit={ask}><Input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Who requested leave?" aria-label="Ask the manager assistant"/><Button size="icon" aria-label="Ask" disabled={busy||!query.trim()}>{busy?<LoaderCircle className="animate-spin"/>:<ArrowRight/>}</Button></form><p aria-live="polite">{answer}</p><div className="assistant-shortcuts">{shortcuts.map(([label,count,view])=><button key={label} onClick={()=>onNavigate(view)}><span>{label}</span><strong>{count}</strong></button>)}</div></section>;
}
