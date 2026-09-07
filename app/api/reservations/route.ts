import { localTime } from '@/lib/roster-model';
import { z } from 'zod';
import { context, KitchenError, routeError } from '@/lib/kitchen-store';
import { bookingSchema, tableSchema, validateBooking, occupies, type BookingState } from '@/lib/reservation-model';
export const dynamic='force-dynamic';
const json=(body:unknown)=>Response.json(body,{headers:{'Cache-Control':'private, no-store'}});
async function access(){const c=await context();if(!c.settings||!['owner','manager','head_chef','supervisor'].includes(c.member.role))throw new KitchenError(403,'Reservations are available to managers, head chefs and supervisors.');return c;}
async function read(c:Awaited<ReturnType<typeof access>>){await c.db.prepare("INSERT OR IGNORE INTO kp_booking_state(id,data,version,mutation_id) VALUES('venue',?,1,'initial')").bind(JSON.stringify({tables:[],bookings:[]})).run();const row=await c.db.prepare("SELECT data,version FROM kp_booking_state WHERE id='venue'").first<{data:string;version:number}>();if(!row)throw new KitchenError(503,'The reservation book is unavailable.');return {data:JSON.parse(row.data) as BookingState,version:row.version};}
export async function GET(){try{const c=await access(),s=await read(c);return json(s);}catch(e){return routeError(e);}}
export async function POST(request:Request){try{
 const origin=request.headers.get('origin');if(request.headers.get('sec-fetch-site')==='cross-site'||origin&&new URL(origin).origin!==new URL(request.url).origin)throw new KitchenError(403,'Save from inside KIPRO.');
 if(!request.headers.get('content-type')?.includes('application/json'))throw new KitchenError(415,'Use the reservation form.');
 const c=await access(),text=await request.text();if(text.length>10000)throw new KitchenError(413,'This form is too large.');
 const b=z.object({action:z.enum(['booking','table']),version:z.number().int().min(1),data:z.unknown()}).strict().parse(JSON.parse(text));
 const s=await read(c);if(s.version!==b.version)throw new KitchenError(409,'The reservation book changed. Refresh and review before saving.');
 let title='';if(b.action==='booking'){const item=bookingSchema.parse(b.data);try{validateBooking(item,s.data);}catch(e){throw new KitchenError(409,(e as Error).message);}s.data.bookings=[...s.data.bookings.filter(x=>x.id!==item.id),item];title=`Booking ${item.status}: ${item.name}`;}else{
 const item=tableSchema.parse(b.data);if(s.data.tables.some(t=>t.id!==item.id&&t.name.toLowerCase()===item.name.toLowerCase()))throw new KitchenError(409,'A table already uses this name.');
 if(s.data.bookings.some(x=>x.tableId===item.id&&occupies(x)&&x.end>localTime(new Date())&&(!item.active||x.guests>item.seats)))throw new KitchenError(409,'Reassign upcoming bookings before reducing capacity or disabling this table.');
 s.data.tables=[...s.data.tables.filter(x=>x.id!==item.id),item];title=`Table updated: ${item.name}`;}
 const token=crypto.randomUUID(),now=new Date().toISOString();const result=await c.db.batch([
 c.db.prepare("UPDATE kp_booking_state SET data=?,version=version+1,mutation_id=? WHERE id='venue' AND version=? AND EXISTS(SELECT 1 FROM kp_members WHERE id=? AND version=?)").bind(JSON.stringify(s.data),token,b.version,c.member.id,c.member.version),
 c.db.prepare("INSERT INTO kp_booking_audit(id,action,actor_id,at,data) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM kp_booking_state WHERE id='venue' AND mutation_id=?)").bind(token,title,c.member.id,now,JSON.stringify(b),token)]);
 if(!result[0].meta.changes)throw new KitchenError(409,'Another person changed the book or your access. Refresh and review.');return json({ok:true,version:b.version+1});
 }catch(e){if(e instanceof z.ZodError)return Response.json({error:e.issues.map(i=>i.message).join(' ')},{status:400});if(e instanceof SyntaxError)return Response.json({error:'Invalid form.'},{status:400});return routeError(e);}}
