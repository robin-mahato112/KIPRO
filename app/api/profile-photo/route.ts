import { env } from 'cloudflare:workers';
import { context, KitchenError, routeError } from '@/lib/kitchen-store';
import { readRoster } from '@/lib/roster-store';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 try{
  const c=await context(true);if(!c.settings)throw new KitchenError(403,'Your access is awaiting approval.');
  const personId=new URL(request.url).searchParams.get('person')??'';const {data}=await readRoster(c);
  if(!data.people.some(p=>p.id===personId&&p.active))throw new KitchenError(404,'That staff photograph was not found.');
  const row=await c.db.prepare('SELECT photo_key FROM kp_staff_profiles WHERE person_id=?').bind(personId).first<{photo_key:string|null}>();
  if(!row?.photo_key||!env.BUCKET)throw new KitchenError(404,'That staff photograph was not found.');
  const object=await env.BUCKET.get(row.photo_key);if(!object)throw new KitchenError(404,'That staff photograph was not found.');
  const headers=new Headers();object.writeHttpMetadata(headers);headers.set('Cache-Control','private, max-age=300');headers.set('X-Content-Type-Options','nosniff');
  return new Response(object.body,{headers});
 }catch(e){return routeError(e);}
}
