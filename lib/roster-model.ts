import { z } from 'zod';

export const ZONE='Australia/Sydney';
export const DAY_NAMES=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
export const STATIONS=['Chef','Kitchen hand','Wharf','Skiff Bar','Main Bar'];
export const departmentOf=(station:string)=>['Wharf','Skiff Bar','Main Bar','Bar','Floor'].includes(station)?'bar':'kitchen';
export const personDepartment=(p:{department?:string;job:string;stations?:string[]})=>p.department??(p.stations?.some(s=>departmentOf(s)==='bar')||/bar|glass/i.test(p.job)?'bar':'kitchen');
const clock=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/,'Use a valid time.');
const identifier=z.string().min(1).max(180);
const text=z.string().trim().max(1000);
export const availabilitySchema=z.array(z.object({off:z.boolean(),start:clock,end:clock}).strict().refine(d=>d.off||d.end>d.start,{message:'Availability must finish after it starts. Use separate days for overnight availability.'})).length(7);
export type Availability=z.infer<typeof availabilitySchema>;
export const defaultAvailability=():Availability=>DAY_NAMES.map(()=>({off:false,start:'00:00',end:'23:59'}));
export const personSchema=z.object({name:z.string().trim().min(1,'Enter a staff name.').max(120),job:z.string().trim().min(1,'Enter a job or station.').max(80),memberId:identifier.nullable(),targetHours:z.number().finite().min(1).max(100),active:z.boolean(),department:z.enum(['kitchen','bar']).optional(),maxHours:z.number().finite().min(1).max(100).optional(),stations:z.array(z.string().min(1).max(80)).max(30).default([]),availability:availabilitySchema}).strict();
export type Person=z.infer<typeof personSchema>&{id:string};
export type PublicPerson=Omit<Person,'availability'|'targetHours'|'memberId'>&Partial<Pick<Person,'availability'|'targetHours'|'memberId'>>&{photoUrl?:string|null;hasPin?:boolean};
const localDateTime=z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/,'Enter a date and time.');
export const shiftSchema=z.object({personId:identifier.nullable(),station:z.string().trim().min(1).max(80),start:localDateTime,end:localDateTime,breakMinutes:z.number().int().min(0).max(240),notes:text}).strict();
export type ShiftInput=z.infer<typeof shiftSchema>;
export type Shift={id:string;personId:string|null;station:string;start:string;end:string;breakMinutes:number;notes:string;status:'draft'|'published'|'cancelled';coverOpen:boolean;revision:number;updatedAt:string};
export type RosterRequest={id:string;kind:'leave'|'cover';personId:string;shiftId:string|null;shiftRevision:number|null;start:string;end:string;reason:string;status:'pending'|'approved'|'declined'|'cancelled';reviewNote:string;reviewedBy:string;createdAt:string;updatedAt:string};
export type Timesheet={attendancePhotoKey?:string;clockInPhotoKey?:string;clockOutPhotoKey?:string;id:string;personId:string;shiftId:string|null;start:string;end:string|null;breakMinutes:number;breakStartedAt:string|null;status:'working'|'submitted'|'approved'|'needs_changes';notes:string;reviewNote:string;reviewedBy:string;updatedAt:string};
export type RosterData={people:Person[];shifts:Shift[];requests:RosterRequest[];timesheets:Timesheet[]};
export type Audit={id:string;action:string;actorName:string;at:string};
export type RosterResponse={departmentAccess?:'kitchen'|'all';version:number;people:PublicPerson[];shifts:Shift[];requests:RosterRequest[];timesheets:Timesheet[];myPersonId:string|null;manageRoster:boolean;manageTimesheets:boolean;manageTeam:boolean;members:{id:string;name:string}[];audit:Audit[];serverNow:string};

const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:ZONE,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function localTime(instant:string|number|Date):string {
 const p=Object.fromEntries(formatter.formatToParts(new Date(instant)).map(p=>[p.type,p.value]));
 return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
const asUTC=(s:string)=>Date.parse(s+'Z');
export function instant(local:string):string {
 if(!localDateTime.safeParse(local).success||!Number.isFinite(asUTC(local))||new Date(asUTC(local)).toISOString().slice(0,16)!==local)throw new Error('Enter a valid date and time.');
 const t=asUTC(local),offsets=new Set<number>();
 for(const delta of [-36,0,36]){const sample=t+delta*3600000;offsets.add(asUTC(localTime(sample))-sample);}
 const matches=[...offsets].map(offset=>t-offset).filter(candidate=>localTime(candidate)===local);
 if(matches.length===0)throw new Error('That Newcastle time does not exist because the clocks move forward. Choose another time.');
 if(matches.length>1)throw new Error('That Newcastle time occurs twice when the clocks move back. Choose a time outside the repeated hour.');
 return new Date(matches[0]).toISOString();
}
export const dayOf=(s:string)=>localTime(s).slice(0,10);
export function addDays(day:string,count:number):string{return new Date(Date.parse(day+'T12:00:00Z')+count*86400000).toISOString().slice(0,10);}
export function weekOf(day:string):string{const d=new Date(day+'T12:00:00Z').getUTCDay();return addDays(day,-((d+6)%7));}
export function validDay(day:string):boolean{return /^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day+'T12:00:00Z'))&&new Date(day+'T12:00:00Z').toISOString().slice(0,10)===day;}
export const hours=(start:string,end:string,breakMinutes=0)=>Math.max(0,(Date.parse(end)-Date.parse(start))/3600000-breakMinutes/60);
export const overlaps=(a:{start:string;end:string},b:{start:string;end:string})=>a.start<b.end&&b.start<a.end;
export function inWeek(shift:Shift,week:string){const d=dayOf(shift.start);return d>=week&&d<addDays(week,7);}
export function available(person:Pick<Person,'availability'>,shift:{start:string;end:string}):boolean {
 // Split at each local midnight so overnight work checks both calendar days.
 let cursor=shift.start;
 while(cursor<shift.end){
  const local=localTime(cursor),day=local.slice(0,10),next=instant(addDays(day,1)+'T00:00');
  const end=shift.end<next?shift.end:next;
  const index=(new Date(day+'T12:00:00Z').getUTCDay()+6)%7,rule=person.availability[index];
  const endClock=end===next?'24:00':localTime(end).slice(11),limit=rule.end==='23:59'?'24:00':rule.end;
  if(rule.off||local.slice(11)<rule.start||endClock>limit)return false;
  cursor=end;
 }
 return true;
}
export function shiftIssues(shift:Shift,data:Pick<RosterData,'people'|'shifts'|'requests'>):string[]{
 if(shift.status==='cancelled'||!shift.personId)return [];
 const person=data.people.find(p=>p.id===shift.personId);
 if(!person?.active)return ['The assigned staff member is inactive.'];
 const issues:string[]=[];
 if(person.department&&person.department!==departmentOf(shift.station))issues.push(`${person.name} belongs to the other department.`);
 if(person.maxHours&&data.shifts.filter(s=>s.id!==shift.id&&s.status!=='cancelled'&&s.personId===person.id&&inWeek(s,weekOf(dayOf(shift.start)))).reduce((n,s)=>n+hours(s.start,s.end,s.breakMinutes),hours(shift.start,shift.end,shift.breakMinutes))>person.maxHours)issues.push(`${person.name} would exceed their maximum weekly hours.`);
 if(!available(person,shift))issues.push(`${person.name} is unavailable for part of this shift.`);
 if(data.shifts.some(s=>s.id!==shift.id&&s.status!=='cancelled'&&s.personId===shift.personId&&overlaps(s,shift)))issues.push(`${person.name} already has an overlapping shift.`);
 if(data.requests.some(r=>r.kind==='leave'&&r.status==='approved'&&r.personId===shift.personId&&overlaps(r,shift)))issues.push(`${person.name} has approved time off during this shift.`);
 return issues;
}
