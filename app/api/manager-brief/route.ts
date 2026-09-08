import { context,KitchenError,routeError } from '@/lib/kitchen-store';
import { readRoster } from '@/lib/roster-store';
import { dayOf,localTime } from '@/lib/roster-model';
import { can } from '@/lib/kitchen-model';

export const dynamic='force-dynamic';

export async function GET(){
 try{
  const c=await context();
  if(!c.settings||!['owner','manager','head_chef','supervisor'].includes(c.member.role))throw new KitchenError(403,'The manager brief is only available to venue leaders.');
  const {data}=await readRoster(c),today=localTime(new Date()).slice(0,10),names=new Map(data.people.map(p=>[p.id,p.name]));
  const pendingAccess=can(c.member.role,'team',c.settings.roles)?await c.db.prepare("SELECT COUNT(*) AS n FROM kp_members WHERE role='pending'").first<{n:number}>():null;
  const pendingLeave=data.requests.filter(r=>r.kind==='leave'&&r.status==='pending').map(r=>({id:r.id,name:names.get(r.personId)??'Staff member',start:r.start,end:r.end,reason:r.reason}));
  const pendingTimesheets=data.timesheets.filter(t=>t.status==='submitted'||t.status==='needs_changes').map(t=>({id:t.id,name:names.get(t.personId)??'Staff member',status:t.status,start:t.start,end:t.end}));
  const openShifts=data.shifts.filter(s=>s.status!=='cancelled'&&!s.personId&&dayOf(s.start)>=today).map(s=>({id:s.id,station:s.station,start:s.start,end:s.end,status:s.status})).slice(0,12);
  const workingNow=data.timesheets.filter(t=>t.status==='working').map(t=>({id:t.id,name:names.get(t.personId)??'Staff member',start:t.start,onBreak:!!t.breakStartedAt}));
  return Response.json({pendingAccess:Number(pendingAccess?.n??0),pendingLeave,pendingTimesheets,openShifts,workingNow,generatedAt:new Date().toISOString()},{headers:{'Cache-Control':'private, no-store'}});
 }catch(e){return routeError(e);}
}
