import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { context, KitchenError, routeError } from '@/lib/kitchen-store';
import { can } from '@/lib/kitchen-model';
import { readRoster } from '@/lib/roster-store';
import { hashPin } from '@/lib/staff-profile';

export const dynamic='force-dynamic';
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const sameOrigin=(request:Request)=>{const origin=request.headers.get('origin');return !origin||new URL(origin).host===new URL(request.url).host||new URL(origin).host===request.headers.get('host');};
async function target(request:Request,personId:string){
 const c=await context();if(!c.settings)throw new KitchenError(403,'A manager needs to approve your access first.');
 const {data}=await readRoster(c);const person=data.people.find(p=>p.id===personId&&p.active);if(!person)throw new KitchenError(404,'That staff profile was not found.');
 const mine=person.memberId===c.member.id,manage=can(c.member.role,'roster',c.settings.roles);if(!mine&&!manage)throw new KitchenError(403,'You can only edit your own profile.');
 return {c,person};
}
export async function POST(request:Request){
 try{
  if(!sameOrigin(request)||request.headers.get('sec-fetch-site')==='cross-site')throw new KitchenError(403,'Open this form inside KIPRO.');
  const content=request.headers.get('content-type')??'';
  if(content.includes('multipart/form-data')){
   const form=await request.formData(),personId=String(form.get('personId')??''),file=form.get('photo');
   const {c,person}=await target(request,personId);
   if(!(file instanceof File))throw new KitchenError(400,'Choose a profile photograph.');
   if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new KitchenError(400,'Use a JPG, PNG or WebP photograph.');
   if(file.size>5*1024*1024)throw new KitchenError(413,'Profile photographs must be 5 MB or smaller.');
   if(!env.BUCKET)throw new KitchenError(503,'Photo storage is unavailable. Try again later.');
   const extension=file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg',key=`profiles/${person.id}/${crypto.randomUUID()}.${extension}`,now=new Date().toISOString();
   await env.BUCKET.put(key,await file.arrayBuffer(),{httpMetadata:{contentType:file.type,cacheControl:'private, max-age=300'}});
   await c.db.prepare(`INSERT INTO kp_staff_profiles(person_id,photo_key,pin_failures,updated_at) VALUES(?,?,0,?)
    ON CONFLICT(person_id) DO UPDATE SET photo_key=excluded.photo_key,updated_at=excluded.updated_at`).bind(person.id,key,now).run();
   return json({ok:true,photoUrl:`/api/profile-photo?person=${encodeURIComponent(person.id)}&v=${Date.now()}`});
  }
  if(!content.includes('application/json'))throw new KitchenError(415,'Use the profile form to save changes.');
  const raw=await request.json(),input=z.object({action:z.literal('set_pin'),personId:z.string().min(1).max(180),pin:z.string().regex(/^\d{4}$/,'Enter exactly four numbers.')}).strict().parse(raw);
  const {c,person}=await target(request,input.personId),secured=await hashPin(input.pin),now=new Date().toISOString();
  await c.db.prepare(`INSERT INTO kp_staff_profiles(person_id,pin_salt,pin_hash,pin_failures,pin_locked_until,updated_at) VALUES(?,?,?,0,NULL,?)
   ON CONFLICT(person_id) DO UPDATE SET pin_salt=excluded.pin_salt,pin_hash=excluded.pin_hash,pin_failures=0,pin_locked_until=NULL,updated_at=excluded.updated_at`)
   .bind(person.id,secured.salt,secured.hash,now).run();
  return json({ok:true});
 }catch(e){if(e instanceof z.ZodError)return json({error:e.issues.map(i=>i.message).join(' ')},400);return routeError(e);}
}
