import { z } from 'zod';
import { context,requirePermission,KitchenError,routeError } from '@/lib/kitchen-store';
import { readRoster,commitRoster } from '@/lib/roster-store';
import { defaultAvailability } from '@/lib/roster-model';
import { generatePin,hashPin,profileRows } from '@/lib/staff-profile';
import { can } from '@/lib/kitchen-model';
export const dynamic='force-dynamic';
export async function GET(){try{const c=await context();if(!c.settings)return Response.json({pending:true,email:c.member.email},{headers:{'Cache-Control':'no-store'}});const {data}=await readRoster(c),profiles=await profileRows(c),mine=data.people.find(p=>p.memberId===c.member.id&&p.active);return Response.json({member:c.member,mine:mine??null,pinReady:mine?profiles.get(mine.id)?.pin_hash?.startsWith('v2:')??false:false,manage:can(c.member.role,'roster',c.settings.roles),people:data.people.filter(p=>p.active).map(p=>({id:p.id,name:p.name,job:p.job,linked:!!p.memberId,pinReady:profiles.get(p.id)?.pin_hash?.startsWith('v2:')??false,photoReady:!!profiles.get(p.id)?.photo_key}))},{headers:{'Cache-Control':'private, no-store'}});}catch(e){return routeError(e);}}
export async function POST(request:Request){try{
 const origin=request.headers.get('origin');if(request.headers.get('sec-fetch-site')==='cross-site'||origin&&new URL(origin).host!==new URL(request.url).host&&new URL(origin).host!==request.headers.get('host'))throw new KitchenError(403,'Open setup inside KIPRO.');
 const c=await context();requirePermission(c,'roster');
 const raw=await request.json(),issue=z.object({action:z.literal('issue_pin'),personId:z.string().min(1).max(180)}).strict().safeParse(raw);
 if(issue.success){const {data}=await readRoster(c),person=data.people.find(p=>p.id===issue.data.personId&&p.active);if(!person)throw new KitchenError(404,'That staff profile was not found.');const pin=generatePin(),secure=await hashPin(pin),now=new Date().toISOString();await c.db.prepare('INSERT INTO kp_staff_profiles(person_id,pin_salt,pin_hash,pin_failures,updated_at) VALUES(?,?,?,0,?) ON CONFLICT(person_id) DO UPDATE SET pin_salt=excluded.pin_salt,pin_hash=excluded.pin_hash,pin_failures=0,pin_locked_until=NULL,updated_at=excluded.updated_at').bind(person.id,secure.salt,secure.hash,now).run();return Response.json({ok:true,personId:person.id,issuedPin:pin});}
 const b=z.object({name:z.string().trim().min(1).max(120),job:z.string().trim().min(1).max(80),pin:z.string().regex(/^\d{4}$/)}).strict().parse(raw);
 const secure=await hashPin(b.pin),{data,version}=await readRoster(c),existing=data.people.find(p=>p.memberId===c.member.id&&p.active),now=new Date().toISOString();
 const person=existing??{id:crypto.randomUUID(),name:b.name,job:b.job,memberId:c.member.id,targetHours:38,active:true,stations:[],availability:defaultAvailability()};
 if(!existing)await commitRoster(c,version,[{kind:'person',record:person}],'Created own staff clock profile',now);
 await c.db.prepare('INSERT INTO kp_staff_profiles(person_id,pin_salt,pin_hash,pin_failures,updated_at) VALUES(?,?,?,0,?) ON CONFLICT(person_id) DO UPDATE SET pin_salt=excluded.pin_salt,pin_hash=excluded.pin_hash,pin_failures=0,pin_locked_until=NULL,updated_at=excluded.updated_at').bind(person.id,secure.salt,secure.hash,now).run();
 return Response.json({ok:true,personId:person.id});
 }catch(e){if(e instanceof z.ZodError)return Response.json({error:'Enter your name, role and exactly four PIN digits.'},{status:400});return routeError(e);}}
