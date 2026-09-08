'use client';
import { CalendarDays,Users,TabletSmartphone,ArrowRight,UserCheck,Clock3,MessageSquare } from 'lucide-react';
import { useEffect,useState } from 'react';
import { Button } from '@/components/ui/button';
import type { KitchenRecord } from '@/lib/kitchen-model';
import AnnouncementsPanel from './announcements-panel';
import ManagerAssistant from './manager-assistant';
export default function OperationsHome({records,onNavigate,teamAccess}:{records:KitchenRecord[];onNavigate:(view:string)=>void;teamAccess:boolean}){const [staff,setStaff]=useState<{people:{pinReady:boolean;linked:boolean}[]}|null>(null);useEffect(()=>{fetch('/api/onboarding').then(async r=>{if(r.ok)setStaff(await r.json() as {people:{pinReady:boolean;linked:boolean}[]});}).catch(()=>{});},[]);
 void records;
 const cards=[...(teamAccess?[{view:'team',icon:UserCheck,title:'Approve people',note:'Review access before staff enter'}]:[]),{view:'roster',icon:CalendarDays,title:'Plan roster',note:'Kitchen and bar in one weekly grid'},{view:'roster',icon:Clock3,title:'Review timesheets',note:'Compare scheduled and worked hours'},{view:'setup',icon:TabletSmartphone,title:'Staff clock',note:staff?`${staff.people?.filter(p=>p.pinReady).length??0} PINs ready`:'Check kiosk readiness'},{view:'home',icon:MessageSquare,title:'Team news',note:'Publish service updates'},{view:'roster',icon:Users,title:'Leave & cover',note:'Resolve requests before publishing'}];
 return <div className="operations-home"><ManagerAssistant onNavigate={onNavigate} teamAccess={teamAccess}/><section className="ops-welcome"><div><p>QUEENS WHARF · TODAY</p><h1>Run the next service.</h1><span>Approve the team, close roster gaps, review hours and keep staff informed.</span><Button onClick={()=>onNavigate('roster')}><CalendarDays/>Open roster<ArrowRight/></Button></div><img src="/images/venue-original.webp" alt="Queens Wharf waterfront venue"/></section><div className="ops-launchpad">{cards.map(c=><button key={c.title} onClick={()=>onNavigate(c.view)}><c.icon/><strong>{c.title}</strong><span>{c.note}</span><ArrowRight/></button>)}</div><AnnouncementsPanel compact/></div>;
}
