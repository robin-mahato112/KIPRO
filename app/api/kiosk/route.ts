import { env } from 'cloudflare:workers';
import { can } from '@/lib/kitchen-model';
import { z } from 'zod';
import { context, KitchenError, routeError } from '@/lib/kitchen-store';
import { readRoster, commitRoster, type RosterChange } from '@/lib/roster-store';
import { profileRows, profilePhotoUrl, verifyPin } from '@/lib/staff-profile';
import { dayOf, localTime, type Timesheet } from '@/lib/roster-model';
export const dynamic='force-dynamic';
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const today=()=>localTime(new Date()).slice(0,10);
export async function GET(){
 try{const c=await context(true);if(!c.settings)throw new KitchenError(403,'A manager needs to approve this kiosk account.');const {data,version}=await readRoster(c),profiles=await profileRows(c),day=today();
  const people=data.people.filter(p=>p.active&&profiles.get(p.id)?.pin_hash?.startsWith('v2:')).map(p=>{const profile=profiles.get(p.id),working=data.timesheets.find(t=>t.personId===p.id&&t.status==='working');const shifts=data.shifts.filter(s=>s.personId===p.id&&s.status==='published'&&(dayOf(s.start)===day||s.start<=new Date().toISOString()&&s.end>new Date().toISOString())&&!data.timesheets.some(t=>t.shiftId===s.id)).map(s=>({id:s.id,start:s.start,end:s.end,station:s.station}));return {id:p.id,name:p.name,job:p.job,photoUrl:profilePhotoUrl(p.id,profile?.photo_key),working:working?{onBreak:!!working.breakStartedAt,start:working.start}:null,shifts};});
  return json({version,people,setupNeeded:data.people.filter(p=>p.active&&!profiles.get(p.id)?.pin_hash?.startsWith('v2:')).length,manage:can(c.member.role,'roster',c.settings.roles),serverNow:new Date().toISOString()});
 }catch(e){return routeError(e);}
}
export async function POST(request:Request){
 try{const origin=request.headers.get('origin');if(request.headers.get('sec-fetch-site')==='cross-site'||origin&&new URL(origin).host!==new URL(request.url).host&&new URL(origin).host!==request.headers.get('host'))throw new KitchenError(403,'Open the staff clock inside KIPRO.');
  const input=z.object({personId:z.string().min(1).max(180),pin:z.string().regex(/^\d{4}$/),event:z.enum(['in','break','resume','out']),shiftId:z.string().max(180).nullable().optional(),photo:z.string().max(400000).optional(),version:z.number().int().min(1)}).strict().parse(await request.json());
  const c=await context(true);if(!c.settings)throw new KitchenError(403,'A manager needs to approve this kiosk account.');const {data,version}=await readRoster(c);if(version!==input.version)throw new KitchenError(409,'The clock changed. Refresh and try again.');
  const person=data.people.find(p=>p.id===input.personId&&p.active);if(!person)throw new KitchenError(404,'That staff profile was not found.');
  const profile=await c.db.prepare('SELECT * FROM kp_staff_profiles WHERE person_id=?').bind(person.id).first<{pin_salt:string|null;pin_hash:string|null;pin_failures:number;pin_locked_until:string|null}>();
  const now=new Date(),nowIso=now.toISOString();if(!profile?.pin_salt||!profile.pin_hash)throw new KitchenError(403,'Ask a manager to set up your staff PIN.');
  if(profile.pin_locked_until&&profile.pin_locked_until>nowIso)throw new KitchenError(429,'Too many attempts. Ask a manager or wait ten minutes.');
  if(!profile.pin_hash.startsWith('v2:'))throw new KitchenError(409,'Your PIN needs resetting. Ask a manager to open Staff setup.');
  const attempts=await c.db.prepare('UPDATE kp_staff_profiles SET pin_failures=pin_failures+1 WHERE person_id=? AND pin_hash=? AND (pin_locked_until IS NULL OR pin_locked_until<=?) AND pin_failures<5 RETURNING pin_failures').bind(person.id,profile.pin_hash,nowIso).first<{pin_failures:number}>();
  if(!attempts)throw new KitchenError(429,'Too many attempts. Ask a manager to reset your PIN.');
  if(!await verifyPin(input.pin,profile.pin_salt,profile.pin_hash)){
   const failures=attempts.pin_failures,locked=failures>=5?new Date(now.getTime()+10*60000).toISOString():null;
   if(locked)await c.db.prepare('UPDATE kp_staff_profiles SET pin_failures=0,pin_locked_until=?,updated_at=? WHERE person_id=? AND pin_hash=?').bind(locked,nowIso,person.id,profile.pin_hash).run();
   throw new KitchenError(401,'That PIN was not accepted.');
  }
  await c.db.prepare('UPDATE kp_staff_profiles SET pin_failures=0,pin_locked_until=NULL,updated_at=? WHERE person_id=?').bind(nowIso,person.id).run();
  const working=data.timesheets.find(t=>t.personId===person.id&&t.status==='working'),changes:RosterChange[]=[];let action='';
  if(input.event==='in'){
   if(working)throw new KitchenError(409,'You are already clocked in.');const shift=input.shiftId?data.shifts.find(s=>s.id===input.shiftId):null;
   if(input.shiftId&&!shift)throw new KitchenError(409,'The selected shift is no longer available. Refresh the clock.');
   if(shift&&(shift.personId!==person.id||shift.status!=='published'))throw new KitchenError(403,'Choose your own published shift.');
   if(shift&&data.timesheets.some(t=>t.shiftId===shift.id))throw new KitchenError(409,'This shift already has a timesheet.');
   if(c.member.role==='kiosk'&&!input.photo)throw new KitchenError(400,'Take a clock-in photo first.');
   const timesheet:Timesheet={id:crypto.randomUUID(),personId:person.id,shiftId:shift?.id??null,start:nowIso,end:null,breakMinutes:0,breakStartedAt:null,status:'working',notes:'KIPRO staff-room clock',reviewNote:'',reviewedBy:'',updatedAt:nowIso};changes.push({kind:'timesheet',record:timesheet});action=`${person.name} clocked in at the staff-room kiosk`;
  }else{
   if(!working)throw new KitchenError(409,'You are not clocked in.');if(input.event==='break'&&working.breakStartedAt||input.event==='resume'&&!working.breakStartedAt)throw new KitchenError(409,'Your break status changed. Refresh first.');
   if(input.event==='out'&&c.member.role==='kiosk'&&!input.photo)throw new KitchenError(400,'Take a clock-out photo first.');
   const added=(input.event==='out'||input.event==='resume')&&working.breakStartedAt?(Date.parse(nowIso)-Date.parse(working.breakStartedAt))/60000:0;
   changes.push({kind:'timesheet',record:{...working,breakMinutes:working.breakMinutes+added,breakStartedAt:input.event==='break'?nowIso:null,end:input.event==='out'?nowIso:null,status:input.event==='out'?'submitted':'working',updatedAt:nowIso}});
   action=`${person.name} ${input.event==='out'?'clocked out':input.event==='break'?'started a break':'finished a break'} at the staff-room kiosk`;
  }
  let photoKey:string|undefined;
  if((input.event==='in'||input.event==='out')&&input.photo){if(!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(input.photo))throw new KitchenError(400,'Take a new JPEG clock photo.');const bytes=Uint8Array.from(atob(input.photo.split(',')[1]),c=>c.charCodeAt(0));if(bytes[0]!==255||bytes[1]!==216)throw new KitchenError(400,'Invalid clock photo.');if(!env.BUCKET)throw new KitchenError(503,'Photo storage unavailable. Your clock action has not been recorded.');const timesheet=changes[0].record as Timesheet;photoKey=`attendance/${timesheet.id}/${input.event}`;await env.BUCKET.put(photoKey,bytes,{httpMetadata:{contentType:'image/jpeg'}});if(input.event==='in'){timesheet.attendancePhotoKey=photoKey;timesheet.clockInPhotoKey=photoKey;}else timesheet.clockOutPhotoKey=photoKey;}
  let next;try{next=await commitRoster(c,version,changes,action,nowIso);}catch(e){if(photoKey)await env.BUCKET?.delete(photoKey);throw e;}return json({ok:true,version:next,event:input.event,name:person.name});
 }catch(e){if(e instanceof z.ZodError)return json({error:'Enter your four-digit PIN.'},400);return routeError(e);}
}
