import { z } from 'zod';
import { context,requirePermission,KitchenError,routeError } from '@/lib/kitchen-store';
import { can, KINDS, schemas, PERMISSIONS, type Kind, type Member, type KitchenSettings } from '@/lib/kitchen-model';
export const dynamic='force-dynamic';
const json=(data:unknown)=>Response.json(data,{headers:{'Cache-Control':'private, no-store'}});
const parse=<T>(schema:z.ZodType<T>,data:unknown):T=>{const r=schema.safeParse(data);if(!r.success)throw new KitchenError(400,r.error.issues.map(i=>i.message).join(' '));return r.data;};
type Row={id:string;kind:Kind;data:string;version:number;archived:number;updated_at:string;updated_by:string};
export async function GET(request:Request) {
 try {
  const c=await context();
  if(!c.settings) return json({member:c.member,pending:true});
  const historyId=new URL(request.url).searchParams.get('history');
  if(historyId){
    const record=await c.db.prepare('SELECT id,kind FROM kp_records WHERE id=?').bind(historyId).first();
    if(record&&c.member.role==='staff'&&!['menu','task'].includes(String(record.kind)))throw new KitchenError(403,'This record is only available in the manager workspace.');
    if(!record) throw new KitchenError(404,'That record was not found.');
    const rows=await c.db.prepare('SELECT * FROM kp_history WHERE record_id=? ORDER BY at DESC LIMIT 100').bind(historyId).all();
    return json({history:rows.results.map(r=>({...r,data:JSON.parse(r.data as string)}))});
  }
  const [records,members,history]=await Promise.all([
    c.db.prepare(`SELECT id,kind,data,version,archived,updated_at,updated_by FROM kp_records ${c.member.role==='staff'?"WHERE kind IN ('menu','task')":''} ORDER BY updated_at DESC,id`).all<Row>(),
    can(c.member.role,'team',c.settings.roles)?c.db.prepare('SELECT id,email,name,role,version FROM kp_members ORDER BY joined_at').all<Member>():Promise.resolve({results:[c.member]}),
    c.db.prepare(`SELECT * FROM kp_history ${c.member.role==='staff'?"WHERE kind IN ('menu','task')":can(c.member.role,'team',c.settings.roles)?'':"WHERE kind NOT IN ('member','settings')"} ORDER BY at DESC LIMIT 100`).all(),
  ]);
  return json({member:c.member,settings:c.settings,settingsVersion:c.settingsVersion,members:members.results,
    records:records.results.map(r=>({...r,data:JSON.parse(r.data)})),history:history.results.map(r=>({...r,data:JSON.parse(r.data as string)}))});
 }catch(e){return routeError(e);}
}
export async function POST(request:Request) {
 try {
  const origin=request.headers.get('origin');
  const host=request.headers.get('host');
  if(request.headers.get('sec-fetch-site')==='cross-site' || (origin && new URL(origin).host!==new URL(request.url).host && new URL(origin).host!==host)) throw new KitchenError(403,'Open this form in your KitchenProof app to save changes.');
  if(!request.headers.get('content-type')?.includes('application/json'))throw new KitchenError(415,'Use the kitchen form to make changes.');
  const c=await context();
  if(!c.settings)throw new KitchenError(403,'A manager needs to approve your access first.');
  const text=await request.text();
  if(text.length>40000) throw new KitchenError(413,'This record is too large. Shorten the notes and try again.');
  let raw:unknown;try{raw=JSON.parse(text);}catch{throw new KitchenError(400,'The submitted form could not be read.');}
  const b=parse(z.object({action:z.enum(['save','archive','restore','settings','member']),id:z.string().max(180).optional(),kind:z.enum(KINDS).optional(),version:z.number().int().min(1).optional(),data:z.unknown().optional(),historyId:z.string().optional(),archived:z.boolean().optional()}).strict(),raw);
  const now=new Date().toISOString(),mutation=crypto.randomUUID();
  if(b.action==='settings') {
    requirePermission(c,'team');
    const permissionSchema=z.object(Object.fromEntries(PERMISSIONS.map(k=>[k,z.boolean()])) as Record<typeof PERMISSIONS[number],z.ZodBoolean>).strict();
    const data=parse(z.object({name:z.string().trim().min(1).max(100),roles:z.object({manager:permissionSchema,head_chef:permissionSchema,supervisor:permissionSchema,staff:permissionSchema}).strict()}).strict(),b.data) as KitchenSettings;
    if(b.version===undefined || b.version!==c.settingsVersion)throw new KitchenError(409,'Settings changed while you were editing. Refresh to review the latest version.');
    const result=await c.db.batch([
      c.db.prepare("UPDATE kp_settings SET data=?,version=version+1 WHERE id='kitchen' AND version=?").bind(JSON.stringify(data),b.version),
      c.db.prepare(`INSERT INTO kp_history(id,record_id,kind,title,action,data,archived,record_version,actor_id,actor_name,at)
        SELECT ?,'kitchen','settings','Kitchen permissions','Updated',?,0,?,?,?,? WHERE changes()=1`).bind(mutation,JSON.stringify(data),b.version+1,c.member.id,c.member.name,now)
    ]);
    if(!result[0].meta.changes)throw new KitchenError(409,'Settings have changed. Refresh before saving again.');
    return json({ok:true});
  }
  if(b.action==='member') {
    requirePermission(c,'team');
    const data=parse(z.object({role:z.enum(['manager','head_chef','supervisor','staff','kiosk','pending'])}).strict(),b.data);
    const member=await c.db.prepare('SELECT * FROM kp_members WHERE id=?').bind(b.id??'').first<Member>();
    if(!member)throw new KitchenError(404,'This team member was not found.');
    if(member.role==='owner')throw new KitchenError(403,'The owner keeps full access.');
    if(b.version===undefined || b.version!==member.version)throw new KitchenError(409,'This role changed. Refresh before saving.');
    const result=await c.db.batch([
      c.db.prepare("UPDATE kp_members SET role=?,version=version+1 WHERE id=? AND version=? AND role<>'owner'").bind(data.role,member.id,b.version),
      c.db.prepare(`INSERT INTO kp_history(id,record_id,kind,title,action,data,archived,record_version,actor_id,actor_name,at)
        SELECT ?,?,'member',?,'Role changed',?,0,?,?,?,? WHERE changes()=1`).bind(mutation,member.id,member.name,JSON.stringify({role:data.role}),b.version+1,c.member.id,c.member.name,now)
    ]);
    if(!result[0].meta.changes)throw new KitchenError(409,'This role changed. Refresh before saving.');
    return json({ok:true});
  }
  const old=b.id?await c.db.prepare('SELECT * FROM kp_records WHERE id=?').bind(b.id).first<Row>():null;
  if(b.id&&!old)throw new KitchenError(404,'This record was not found.');
  const kind=old?.kind??b.kind;
  if(!kind)throw new KitchenError(400,'Choose a record type.');
  requirePermission(c,kind);
  if(old && b.version!==old.version)throw new KitchenError(409,'Someone saved a newer version. Your form is unchanged; close it and reopen the record to compare before saving.');
  let data=old?JSON.parse(old.data):b.data;
  let archived=old?.archived??0,action=old?'Updated':'Created';
  if(b.action==='save') data=parse(schemas[kind] as z.ZodTypeAny,b.data);
  if(b.action==='archive'){
    if(!old)throw new KitchenError(400,'Choose a saved record.');
    archived=b.archived?1:0;action=archived?'Archived':'Unarchived';
  }
  if(b.action==='restore'){
    if(!old)throw new KitchenError(400,'Choose a saved record.');
    const snapshot=await c.db.prepare('SELECT * FROM kp_history WHERE id=? AND record_id=? AND kind=?').bind(b.historyId??'',old.id,kind).first<{data:string;archived:number;record_version:number}>();
    if(!snapshot)throw new KitchenError(404,'That saved version was not found.');
    data=parse(schemas[kind] as z.ZodTypeAny,JSON.parse(snapshot.data));archived=snapshot.archived;action='Restored version '+snapshot.record_version;
  }
  const id=old?.id??crypto.randomUUID(),version=(old?.version??0)+1,encoded=JSON.stringify(data);
  const write=old?c.db.prepare('UPDATE kp_records SET data=?,archived=?,version=?,updated_at=?,updated_by=?,mutation_id=? WHERE id=? AND version=?')
    .bind(encoded,archived,version,now,c.member.name,mutation,id,old.version)
    :c.db.prepare('INSERT INTO kp_records(id,kind,data,version,archived,updated_at,updated_by,mutation_id) VALUES(?,?,?,1,0,?,?,?)')
    .bind(id,kind,encoded,now,c.member.name,mutation);
  const steps=[write];
  // Preserve an imported record's initial version on its first edit as well.
  if(old)steps.push(c.db.prepare(`INSERT INTO kp_history(id,record_id,kind,title,action,data,archived,record_version,actor_id,actor_name,at)
    SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM kp_records WHERE id=? AND mutation_id=?)
    AND NOT EXISTS(SELECT 1 FROM kp_history WHERE record_id=? AND record_version=?)`)
    .bind(crypto.randomUUID(),old.id,kind,JSON.parse(old.data).name,'Initial version',old.data,old.archived,old.version,'import',old.updated_by,old.updated_at,id,mutation,old.id,old.version));
  steps.push(c.db.prepare(`INSERT INTO kp_history(id,record_id,kind,title,action,data,archived,record_version,actor_id,actor_name,at)
    SELECT ?,id,kind,?,?,data,archived,version,?,?,? FROM kp_records WHERE id=? AND mutation_id=?`)
    .bind(mutation,data.name,action,c.member.id,c.member.name,now,id,mutation));
  const result=await c.db.batch(steps);
  if(!result[0].meta.changes)throw new KitchenError(409,'Someone saved a newer version. Refresh before saving again.');
  return json({ok:true,id,version});
 }catch(e){return routeError(e);}
}
