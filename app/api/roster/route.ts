import { planAssignments,assignedShift } from '@/lib/roster-planner';
import { z } from 'zod';
import { context, requirePermission, KitchenError, routeError } from '@/lib/kitchen-store';
import { can } from '@/lib/kitchen-model';
import { readRoster, commitRoster, type RosterChange } from '@/lib/roster-store';
import { departmentOf, availabilitySchema, personSchema, shiftSchema, instant, localTime, dayOf, addDays, validDay, weekOf, inWeek, hours, overlaps, shiftIssues, type Shift, type RosterRequest, type Timesheet, type RosterResponse } from '@/lib/roster-model';
import { profileRows, profilePhotoUrl } from '@/lib/staff-profile';

export const dynamic='force-dynamic';
const json=(body:unknown)=>Response.json(body,{headers:{'Cache-Control':'private, no-store'}});
function parse<T>(schema:z.ZodType<T>,value:unknown):T {
 const r=schema.safeParse(value);if(!r.success)throw new KitchenError(400,r.error.issues.map(i=>i.message).join(' '));return r.data;
}
const id=z.string().min(1).max(180),note=z.string().trim().max(1000);
function toInstant(value:string){try{return instant(value);}catch(e){throw new KitchenError(400,(e as Error).message);}}
function interval(start:string,end:string,breakMinutes=0,maxHours=24){
 if(end<=start)throw new KitchenError(400,'The finish must be after the start. For overnight work, choose the following date.');
 if(hours(start,end)>maxHours)throw new KitchenError(400,`This entry cannot exceed ${maxHours} hours.`);
 if(breakMinutes>=(Date.parse(end)-Date.parse(start))/60000)throw new KitchenError(400,'The unpaid break must be shorter than the work period.');
}
const weekSchema=z.string().refine(v=>validDay(v)&&weekOf(v)===v,'Choose a Monday to identify the roster week.');

export async function GET(){
 try{
  const c=await context();if(!c.settings)throw new KitchenError(403,'A manager needs to approve your access first.');
  const {data,version}=await readRoster(c),manageRoster=can(c.member.role,'roster',c.settings.roles),manageTimesheets=can(c.member.role,'timesheet',c.settings.roles),manageTeam=can(c.member.role,'team',c.settings.roles);
  const mine=data.people.find(p=>p.memberId===c.member.id&&p.active),myPersonId=mine?.id??null;
  const [members,audit,profiles]=await Promise.all([
   manageTeam?c.db.prepare("SELECT id,name FROM kp_members WHERE role<>'pending' ORDER BY name").all<{id:string;name:string}>():Promise.resolve({results:[]}),
   manageRoster&&c.member.role!=='head_chef'?c.db.prepare('SELECT id,action,actor_name AS actorName,at FROM kp_roster_audit ORDER BY at DESC,id DESC LIMIT 50').all<{id:string;action:string;actorName:string;at:string}>():Promise.resolve({results:[]}),
   profileRows(c),
  ]);
  const response:RosterResponse={departmentAccess:c.member.role==='head_chef'?'kitchen':'all',version,manageRoster,manageTimesheets,manageTeam,myPersonId,serverNow:new Date().toISOString(),
   people:data.people.map(p=>{const profile=profiles.get(p.id),base={...p,photoUrl:profilePhotoUrl(p.id,profile?.photo_key),hasPin:!!profile?.pin_hash};return manageRoster||p.id===myPersonId?base:{id:p.id,name:p.name,job:p.job,active:p.active,stations:[],photoUrl:base.photoUrl};}),
   shifts:data.shifts.filter(s=>manageRoster||s.status==='published'||s.status==='cancelled'&&s.personId===myPersonId),
   requests:data.requests.filter(r=>manageRoster||r.personId===myPersonId),
   timesheets:data.timesheets.filter(t=>manageTimesheets||t.personId===myPersonId),members:members.results,audit:audit.results};
  return json(response);
 }catch(e){return routeError(e);}
}

export async function POST(request:Request){
 try{
  const origin=request.headers.get('origin');
  if(request.headers.get('sec-fetch-site')==='cross-site'||origin&&new URL(origin).host!==new URL(request.url).host&&new URL(origin).host!==request.headers.get('host'))throw new KitchenError(403,'Open this form in KitchenProof to save changes.');
  if(!request.headers.get('content-type')?.includes('application/json'))throw new KitchenError(415,'Use the roster form to make changes.');
  const c=await context();if(!c.settings)throw new KitchenError(403,'A manager needs to approve your access first.');
  const text=await request.text();if(text.length>20000)throw new KitchenError(413,'This form is too large. Shorten the notes.');
  let raw:unknown;try{raw=JSON.parse(text);}catch{throw new KitchenError(400,'The form could not be read.');}
  const b=parse(z.object({action:z.enum(['bulk_shift','auto_fill','person','availability','shift','cancel_shift','publish','copy_week','offer','leave','claim','review_request','cancel_request','clock','timesheet','review_timesheet']),version:z.number().int().min(1),id:id.optional(),data:z.unknown().optional()}).strict(),raw);
  const {data,version}=await readRoster(c);
  if(version!==b.version)throw new KitchenError(409,'The roster changed while you were editing. Your form is kept; refresh the roster, review the changes and save again.','STALE_ROSTER');
  const now=new Date().toISOString(),changes:RosterChange[]=[];
  const mine=data.people.find(p=>p.memberId===c.member.id&&p.active),manager=can(c.member.role,'roster',c.settings.roles);
  const person=(pid:string)=>{const p=data.people.find(p=>p.id===pid);if(!p)throw new KitchenError(404,'That staff member was not found.');return p;};
  const shift=(sid:string|undefined)=>{const s=data.shifts.find(s=>s.id===sid);if(!s)throw new KitchenError(404,'That shift was not found.');return s;};
  const own=()=>{if(!mine)throw new KitchenError(403,'Ask a manager to link your sign-in account to your roster staff record.');return mine;};
  const checkShift=(s:Shift,shifts=data.shifts)=>{const issues=shiftIssues(s,{...data,shifts});if(issues.length)throw new KitchenError(409,issues.join(' '));};
  const invalidateClaims=(sid:string,except?:string)=>data.requests.filter(r=>r.kind==='cover'&&r.shiftId===sid&&r.status==='pending'&&r.id!==except).forEach(r=>changes.push({kind:'request',record:{...r,status:'cancelled',reviewNote:'The shift changed. Review the latest roster before requesting cover again.',reviewedBy:c.member.name,updatedAt:now}}));
  let action='Roster updated',resultId=b.id;

  if(b.action==='bulk_shift'){
   requirePermission(c,'roster');const input=parse(z.object({mode:z.enum(['move','copy','adjust','reassign']),ids:z.array(id).min(1).max(100),date:z.string().optional(),personId:id.nullable().optional(),minutes:z.number().int().min(-720).max(720).optional()}).strict(),b.data);
   if(new Set(input.ids).size!==input.ids.length)throw new KitchenError(400,'Choose each shift only once.');
   const selected=input.ids.map(shift);if(selected.some(s=>s.status==='cancelled'))throw new KitchenError(409,'Cancelled shifts cannot be changed.');
   if(input.mode!=='copy'&&selected.some(s=>data.timesheets.some(t=>t.shiftId===s.id)))throw new KitchenError(409,'A selected shift has recorded work. Change its timesheet separately.');
   if(['move','copy'].includes(input.mode)&&(!input.date||!validDay(input.date)))throw new KitchenError(400,'Choose a destination date.');
   if(input.mode==='adjust'&&!input.minutes)throw new KitchenError(400,'Choose how many minutes to move the shifts.');
   if(input.mode==='reassign'&&input.personId===undefined)throw new KitchenError(400,'Choose a staff member.');
   const firstDay=selected.map(s=>dayOf(s.start)).sort()[0];
   const dayDelta=input.date?Math.round((Date.parse(input.date+'T12:00:00Z')-Date.parse(firstDay+'T12:00:00Z'))/86400000):0;
   const changeTime=(iso:string)=>{const local=localTime(iso);if(input.mode==='adjust'){const shifted=new Date(Date.parse(local+'Z')+(input.minutes??0)*60000).toISOString().slice(0,16);return toInstant(shifted);}return ['move','copy'].includes(input.mode)?toInstant(addDays(local.slice(0,10),dayDelta)+local.slice(10)):iso;};
   const changed=selected.map(s=>({...s,id:input.mode==='copy'?crypto.randomUUID():s.id,personId:input.personId===undefined?s.personId:input.personId,start:changeTime(s.start),end:changeTime(s.end),status:input.mode==='copy'?'draft' as const:s.status,revision:input.mode==='copy'?1:s.revision+1,coverOpen:false,updatedAt:now}));
   const finalShifts=[...data.shifts.filter(s=>input.mode==='copy'||!input.ids.includes(s.id)),...changed];
   changed.forEach(s=>{interval(s.start,s.end,s.breakMinutes);checkShift(s,finalShifts);changes.push({kind:'shift',record:s});});
   if(input.mode!=='copy')selected.forEach(s=>invalidateClaims(s.id));action=`${input.mode==='copy'?'Copied':'Changed'} ${changed.length} shifts together`;
  }
  if(b.action==='auto_fill'){
   requirePermission(c,'roster');const {week,department}=parse(z.object({week:weekSchema,department:z.enum(['kitchen','bar']).optional()}).strict(),b.data);
   const plan=planAssignments(data,week);if(department)plan.assignments=plan.assignments.filter(a=>departmentOf(shift(a.shiftId).station)===department);if(!plan.assignments.length)throw new KitchenError(400,'No suitable assignments. Check qualified stations, availability and target hours.');
   if(plan.assignments.length>150)throw new KitchenError(400,'Fill up to 150 shifts at a time.');
   plan.assignments.forEach(a=>changes.push({kind:'shift',record:assignedShift(shift(a.shiftId),a.personId)}));action=`Filled ${plan.assignments.length} draft shifts for ${week}`;
  }
  if(b.action==='person'){
   requirePermission(c,'roster');const rawPerson=typeof b.data==='object'&&b.data?{...(b.data as Record<string,unknown>)}:b.data;if(rawPerson&&typeof rawPerson==='object'){delete (rawPerson as Record<string,unknown>).photoUrl;delete (rawPerson as Record<string,unknown>).hasPin;}const input=parse(personSchema,rawPerson),old=b.id?person(b.id):null;
   if(input.memberId!==(old?.memberId??null))requirePermission(c,'team');
   if(input.memberId){
    if(!await c.db.prepare("SELECT id FROM kp_members WHERE id=? AND role<>'pending'").bind(input.memberId).first())throw new KitchenError(400,'Choose an approved account from your kitchen team.');
    if(data.people.some(p=>p.id!==b.id&&p.memberId===input.memberId))throw new KitchenError(409,'That account is already linked to another staff record.');
   }
   if(!input.active&&data.shifts.some(s=>s.personId===b.id&&s.status!=='cancelled'&&s.end>now))throw new KitchenError(409,'Reassign or cancel this staff member’s upcoming shifts before making them inactive.');
   if(!input.active&&data.timesheets.some(t=>t.personId===b.id&&t.status==='working'))throw new KitchenError(409,'This staff member is still clocked in. Finish their timesheet before making them inactive.');
   const p={...input,stations:input.stations??[],id:old?.id??crypto.randomUUID()};changes.push({kind:'person',record:p});resultId=p.id;action=`${old?'Updated':'Added'} staff: ${p.name}`;
  }
  if(b.action==='availability'){
   const target=b.id?person(b.id):own();if(target.id!==mine?.id)requirePermission(c,'roster');
   const input=parse(z.object({availability:availabilitySchema}).strict(),b.data);
   changes.push({kind:'person',record:{...target,availability:input.availability}});action=`Updated weekly availability: ${target.name}`;
  }
  if(b.action==='shift'){
   requirePermission(c,'roster');const input=parse(shiftSchema,b.data),old=b.id?shift(b.id):null;
   const start=toInstant(input.start),end=toInstant(input.end);interval(start,end,input.breakMinutes);
   if(old&&data.timesheets.some(t=>t.shiftId===old.id))throw new KitchenError(409,'This shift has a timesheet. Keep its roster history and edit the timesheet separately.');
   const s:Shift={...input,start,end,id:old?.id??crypto.randomUUID(),status:old?.status==='published'?'published':'draft',revision:(old?.revision??0)+1,coverOpen:false,updatedAt:now};
   checkShift(s);changes.push({kind:'shift',record:s});if(old)invalidateClaims(old.id);resultId=s.id;action=`${old?'Updated':'Added'} ${s.station} shift on ${dayOf(s.start)}`;
  }
  if(b.action==='cancel_shift'){
   requirePermission(c,'roster');const s=shift(b.id);
   if(s.status==='cancelled')throw new KitchenError(409,'This shift is already cancelled.');
   if(data.timesheets.some(t=>t.shiftId===s.id))throw new KitchenError(409,'This shift has a timesheet and cannot be cancelled.');
   changes.push({kind:'shift',record:{...s,status:'cancelled',coverOpen:false,revision:s.revision+1,updatedAt:now}});invalidateClaims(s.id);action=`Cancelled ${s.station} shift on ${dayOf(s.start)}`;
  }
  if(b.action==='publish'){
   requirePermission(c,'roster');const {week,department}=parse(z.object({week:weekSchema,department:z.enum(['kitchen','bar']).optional()}).strict(),b.data);
   const selected=data.shifts.filter(s=>inWeek(s,week)&&s.status==='draft'&&(!department||departmentOf(s.station)===department));
   if(!selected.length)throw new KitchenError(400,'There are no draft shifts to publish in this week.');
   selected.forEach(s=>{checkShift(s);changes.push({kind:'shift',record:{...s,status:'published',revision:s.revision+1,updatedAt:now}});});action=`Published ${selected.length} shifts for the week of ${week}`;
  }
  if(b.action==='copy_week'){
   requirePermission(c,'roster');const {week,department}=parse(z.object({week:weekSchema,department:z.enum(['kitchen','bar']).optional()}).strict(),b.data);
   if(data.shifts.some(s=>s.status!=='cancelled'&&inWeek(s,week)&&(!department||departmentOf(s.station)===department)))throw new KitchenError(409,'Copy into an empty week to avoid duplicating existing shifts.');
   const source=data.shifts.filter(s=>s.status!=='cancelled'&&inWeek(s,addDays(week,-7))&&(!department||departmentOf(s.station)===department));
   if(!source.length)throw new KitchenError(400,'The previous week has no shifts to copy.');
   if(source.length>150)throw new KitchenError(400,'Copy supports up to 150 shifts per week.');
   const move=(s:string)=>{const local=localTime(s);return toInstant(addDays(local.slice(0,10),7)+local.slice(10));};
   const copies=source.map(s=>({...s,id:crypto.randomUUID(),start:move(s.start),end:move(s.end),status:'draft' as const,coverOpen:false,revision:1,updatedAt:now}));
   copies.forEach(s=>{interval(s.start,s.end,s.breakMinutes);checkShift(s,[...data.shifts,...copies]);changes.push({kind:'shift',record:s});});action=`Copied ${copies.length} shifts into the week of ${week}`;
  }
  if(b.action==='offer'){
   const s=shift(b.id),{open}=parse(z.object({open:z.boolean()}).strict(),b.data);
   if(s.personId!==mine?.id)requirePermission(c,'roster');
   if(!s.personId||s.status!=='published'||s.start<=now)throw new KitchenError(400,'Only an assigned, upcoming published shift can be offered for cover.');
   changes.push({kind:'shift',record:{...s,coverOpen:open,revision:s.revision+1,updatedAt:now}});invalidateClaims(s.id);action=`${open?'Requested':'Withdrew'} cover for ${s.station} on ${dayOf(s.start)}`;
  }
  if(b.action==='leave'){
   const input=parse(z.object({personId:id,start:z.string(),end:z.string(),reason:note}).strict(),b.data),p=person(input.personId);
   if(p.id!==mine?.id)requirePermission(c,'roster');if(!p.active)throw new KitchenError(400,'This staff record is inactive.');
   const start=toInstant(input.start),end=toInstant(input.end);interval(start,end,0,24*366);
   if(end<=now)throw new KitchenError(400,'Choose upcoming time off.');
   if(data.requests.some(r=>r.kind==='leave'&&r.personId===p.id&&['pending','approved'].includes(r.status)&&overlaps(r,{start,end})))throw new KitchenError(409,'This staff member already has a request covering part of that period.');
   const r:RosterRequest={id:crypto.randomUUID(),kind:'leave',personId:p.id,shiftId:null,shiftRevision:null,start,end,reason:input.reason,status:'pending',reviewNote:'',reviewedBy:'',createdAt:now,updatedAt:now};
   changes.push({kind:'request',record:r});resultId=r.id;action=`Requested time off: ${p.name}`;
  }
  if(b.action==='claim'){
   const p=own(),s=shift(b.id);
   if(s.status!=='published'||s.start<=now||s.personId===p.id||s.personId&&!s.coverOpen)throw new KitchenError(409,'This shift is not open for cover.');
   checkShift({...s,personId:p.id});
   if(data.requests.some(r=>r.kind==='cover'&&r.shiftId===s.id&&r.personId===p.id&&r.status==='pending'))throw new KitchenError(409,'Your request for this shift is already awaiting approval.');
   const r:RosterRequest={id:crypto.randomUUID(),kind:'cover',personId:p.id,shiftId:s.id,shiftRevision:s.revision,start:s.start,end:s.end,reason:'',status:'pending',reviewNote:'',reviewedBy:'',createdAt:now,updatedAt:now};
   changes.push({kind:'request',record:r});resultId=r.id;action=`${p.name} requested ${s.station} shift on ${dayOf(s.start)}`;
  }
  if(b.action==='review_request'||b.action==='cancel_request'){
   const r=data.requests.find(r=>r.id===b.id);if(!r)throw new KitchenError(404,'That request was not found.');
   let status:'approved'|'declined'|'cancelled',reviewNote='';
   if(b.action==='cancel_request'){
    if(r.personId!==mine?.id||r.status==='approved')requirePermission(c,'roster');
    if(r.status!=='pending'&&!(manager&&r.status==='approved'&&r.kind==='leave'))throw new KitchenError(409,'This request can no longer be cancelled.');status='cancelled';
   }else{
    requirePermission(c,'roster');if(r.status!=='pending')throw new KitchenError(409,'This request has already been reviewed.');
    const input=parse(z.object({status:z.enum(['approved','declined']),reviewNote:note}).strict(),b.data);status=input.status;reviewNote=input.reviewNote;
   }
   if(status==='approved'){
    const p=person(r.personId);if(!p.active)throw new KitchenError(409,'This staff member is inactive.');
    if(r.kind==='leave'){
     if(r.end<=now)throw new KitchenError(409,'This time-off period has already ended.');
     if(data.shifts.some(s=>s.personId===r.personId&&s.status!=='cancelled'&&overlaps(s,r)))throw new KitchenError(409,'Reassign or cancel the overlapping shifts before approving this time off.');
    }else{
     const s=shift(r.shiftId??undefined);
     if(s.status!=='published'||s.revision!==r.shiftRevision||s.start<=now||s.personId&&!s.coverOpen)throw new KitchenError(409,'This shift changed or is no longer open. Cancel the request and check the roster.');
     const updated={...s,personId:r.personId,coverOpen:false,revision:s.revision+1,updatedAt:now};checkShift(updated);
     changes.push({kind:'shift',record:updated});invalidateClaims(s.id,r.id);
    }
   }
   changes.push({kind:'request',record:{...r,status,reviewNote,reviewedBy:c.member.name,updatedAt:now}});action=`${status[0].toUpperCase()+status.slice(1)} ${r.kind==='leave'?'time off':'shift cover'}: ${person(r.personId).name}`;
  }
  if(b.action==='clock'){
   const p=own(),input=parse(z.object({event:z.enum(['in','break','resume','out']),shiftId:id.nullable().optional()}).strict(),b.data);
   const working=data.timesheets.find(t=>t.personId===p.id&&t.status==='working');
   if(input.event==='in'){
    if(working)throw new KitchenError(409,'You are already clocked in.');
    const s=input.shiftId?shift(input.shiftId):null;
    if(s&&(s.personId!==p.id||s.status!=='published'))throw new KitchenError(403,'Choose your own published shift.');
    if(s&&data.timesheets.some(t=>t.shiftId===s.id))throw new KitchenError(409,'This shift already has a timesheet.');
    const t:Timesheet={id:crypto.randomUUID(),personId:p.id,shiftId:s?.id??null,start:now,end:null,breakMinutes:0,breakStartedAt:null,status:'working',notes:'',reviewNote:'',reviewedBy:'',updatedAt:now};
    changes.push({kind:'timesheet',record:t});resultId=t.id;
   }else{
    if(!working)throw new KitchenError(409,'You are not clocked in.');
    if(input.event==='break'&&working.breakStartedAt||input.event==='resume'&&!working.breakStartedAt)throw new KitchenError(409,'Your break status has changed. Refresh first.');
    const breakMinutes=working.breakMinutes+((input.event==='out'||input.event==='resume')&&working.breakStartedAt?(Date.parse(now)-Date.parse(working.breakStartedAt))/60000:0);
    changes.push({kind:'timesheet',record:{...working,breakMinutes,breakStartedAt:input.event==='break'?now:null,end:input.event==='out'?now:null,status:input.event==='out'?'submitted':'working',updatedAt:now}});
   }
   action=`${p.name}: ${input.event==='in'?'clocked in':input.event==='out'?'clocked out':input.event==='break'?'started unpaid break':'finished unpaid break'}`;
  }
  if(b.action==='timesheet'){
   const input=parse(z.object({personId:id,start:z.string(),end:z.string(),breakMinutes:z.number().finite().min(0).max(1440),notes:note}).strict(),b.data);
   const p=person(input.personId),old=b.id?data.timesheets.find(t=>t.id===b.id):null;
   if(b.id&&!old)throw new KitchenError(404,'That timesheet was not found.');
   if(p.id!==mine?.id)requirePermission(c,'timesheet');
   if(old&&old.personId!==p.id)throw new KitchenError(400,'A timesheet cannot be transferred to another staff member.');
   if(old?.status==='approved')throw new KitchenError(409,'Reopen this approved timesheet before changing it.');
   if(old?.status==='working')requirePermission(c,'timesheet');
   const start=toInstant(input.start),end=toInstant(input.end);interval(start,end,input.breakMinutes,36);
   if(end>now)throw new KitchenError(400,'Timesheets record work already completed. Choose a finish time in the past.');
   if(data.timesheets.some(t=>t.id!==old?.id&&t.personId===p.id&&overlaps({start:t.start,end:t.end??now},{start,end})))throw new KitchenError(409,'This overlaps an existing timesheet. Review that entry first.');
   const t:Timesheet={id:old?.id??crypto.randomUUID(),personId:p.id,shiftId:old?.shiftId??null,start,end,breakMinutes:input.breakMinutes,breakStartedAt:null,status:'submitted',notes:input.notes,reviewNote:'',reviewedBy:'',updatedAt:now};
   changes.push({kind:'timesheet',record:t});resultId=t.id;action=`${old?'Corrected':'Submitted'} timesheet: ${p.name}`;
  }
  if(b.action==='review_timesheet'){
   requirePermission(c,'timesheet');const t=data.timesheets.find(t=>t.id===b.id);if(!t)throw new KitchenError(404,'That timesheet was not found.');
   const input=parse(z.object({status:z.enum(['approved','needs_changes','submitted']),reviewNote:note}).strict(),b.data);
   if(t.status==='working'||!t.end)throw new KitchenError(400,'Finish the timesheet before reviewing it.');
   if(input.status==='submitted'&&t.status!=='approved'||input.status!=='submitted'&&t.status==='approved')throw new KitchenError(409,'Reopen an approved timesheet before reviewing it again.');
   if(input.status==='needs_changes'&&!input.reviewNote)throw new KitchenError(400,'Add a note explaining the correction needed.');
   if(input.status==='approved'){
    interval(t.start,t.end,t.breakMinutes,36);
    if(data.timesheets.some(other=>other.id!==t.id&&other.personId===t.personId&&overlaps({start:other.start,end:other.end??now},{start:t.start,end:t.end!})))throw new KitchenError(409,'Resolve the overlapping timesheet before approving this entry.');
   }
   changes.push({kind:'timesheet',record:{...t,status:input.status,reviewNote:input.reviewNote,reviewedBy:c.member.name,updatedAt:now}});action=`${input.status==='approved'?'Approved':input.status==='submitted'?'Reopened':'Requested correction for'} timesheet: ${person(t.personId).name}`;
  }
  const next=await commitRoster(c,version,changes,action,now);return json({ok:true,version:next,id:resultId});
 }catch(e){return routeError(e);}
}
