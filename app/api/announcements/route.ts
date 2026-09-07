import { z } from 'zod';
import { context, KitchenError, routeError } from '@/lib/kitchen-store';
import { can } from '@/lib/kitchen-model';
import { announcementSchema } from '@/lib/announcement-model';
export const dynamic='force-dynamic';
const json=(body:unknown)=>Response.json(body,{headers:{'Cache-Control':'private, no-store'}});
const guard=(request:Request)=>{const origin=request.headers.get('origin');if(request.headers.get('sec-fetch-site')==='cross-site'||origin&&new URL(origin).host!==new URL(request.url).host&&new URL(origin).host!==request.headers.get('host'))throw new KitchenError(403,'Open announcements inside KIPRO.');};
export async function GET(){
 try{const c=await context();if(!c.settings)throw new KitchenError(403,'Your access is awaiting approval.');const now=new Date().toISOString().slice(0,10),mayPost=can(c.member.role,'home',c.settings.roles);
  const rows=await c.db.prepare(`SELECT a.*,EXISTS(SELECT 1 FROM kp_announcement_reads r WHERE r.announcement_id=a.id AND r.member_id=?) acknowledged,
   (SELECT COUNT(*) FROM kp_announcement_reads r WHERE r.announcement_id=a.id) ackCount FROM kp_announcements a
   WHERE a.expires_at IS NULL OR a.expires_at='' OR a.expires_at>=? ORDER BY a.pinned DESC,a.created_at DESC LIMIT 100`).bind(c.member.id,now).all();
  return json({announcements:rows.results,mayPost,memberId:c.member.id});
 }catch(e){return routeError(e);}
}
export async function POST(request:Request){
 try{guard(request);if(!request.headers.get('content-type')?.includes('application/json'))throw new KitchenError(415,'Use the announcement form.');const c=await context();if(!c.settings)throw new KitchenError(403,'Your access is awaiting approval.');
  const body=z.object({action:z.enum(['save','delete','ack']),id:z.string().max(180).optional(),data:z.unknown().optional()}).strict().parse(await request.json()),now=new Date().toISOString();
  if(body.action==='ack'){
   const post=await c.db.prepare('SELECT id FROM kp_announcements WHERE id=?').bind(body.id??'').first();if(!post)throw new KitchenError(404,'That announcement was not found.');
   await c.db.prepare('INSERT OR IGNORE INTO kp_announcement_reads(announcement_id,member_id,read_at) VALUES(?,?,?)').bind(body.id,c.member.id,now).run();return json({ok:true});
  }
  if(!can(c.member.role,'home',c.settings.roles))throw new KitchenError(403,'Your role cannot publish announcements.');
  if(body.action==='delete'){const result=await c.db.prepare('DELETE FROM kp_announcements WHERE id=?').bind(body.id??'').run();if(!result.meta.changes)throw new KitchenError(404,'That announcement was not found.');return json({ok:true});}
  const input=announcementSchema.parse(body.data),id=body.id??crypto.randomUUID(),expires=input.expiresAt||null;
  const old=body.id?await c.db.prepare('SELECT id FROM kp_announcements WHERE id=?').bind(body.id).first():null;if(body.id&&!old)throw new KitchenError(404,'That announcement was not found.');
  await c.db.prepare(`INSERT INTO kp_announcements(id,audience,title,body,pinned,require_ack,expires_at,author_id,author_name,created_at,updated_at)
   VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET audience=excluded.audience,title=excluded.title,body=excluded.body,pinned=excluded.pinned,require_ack=excluded.require_ack,expires_at=excluded.expires_at,updated_at=excluded.updated_at`)
   .bind(id,input.audience,input.title,input.body,input.pinned?1:0,input.requireAck?1:0,expires,c.member.id,c.member.name,old?now:now,now).run();return json({ok:true,id});
 }catch(e){if(e instanceof z.ZodError)return Response.json({error:e.issues.map(i=>i.message).join(' ')},{status:400});return routeError(e);}
}
