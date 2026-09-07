import { getDb } from '@/db';
import { getChatGPTUser } from '@/app/chatgpt-auth';
import { headers } from 'next/headers';
import { DEFAULT_ROLES, can, normalizeSettings, type Member, type KitchenSettings, type Permission } from './kitchen-model';
import { seedMenus } from './kitchen-seed';

export class KitchenError extends Error { constructor(public status:number,message:string,public code?:string){ super(message); } }
export const rawDb=()=>getDb().$client;
export async function context(allowKiosk=false) {
  const [identity,h]=await Promise.all([getChatGPTUser(),headers()]);
  const id=h.get('oai-authenticated-user-id');
  if(!identity || !id) throw new KitchenError(401,'Please sign in again to open your kitchen.');
  const db=rawDb();
  // The initial publication is owner-only. Subsequent identities wait for an
  // explicit role assignment; clients can never choose their own role.
  await db.prepare(`INSERT OR IGNORE INTO kp_members(id,email,name,role,version,joined_at)
    SELECT ?,?,?,CASE WHEN EXISTS(SELECT 1 FROM kp_members WHERE role='owner') THEN 'pending' ELSE 'owner' END,1,?`)
    .bind(id,identity.email,identity.displayName,new Date().toISOString()).run();
  const member=await db.prepare('SELECT * FROM kp_members WHERE id=?').bind(id).first<Member>();
  if(!member) throw new KitchenError(503,'Your account could not be opened. Try again.');
  if(member.role==='kiosk'&&!allowKiosk)throw new KitchenError(403,'This account is restricted to the staff-room clock. Sign out to use a personal account.','KIOSK_ONLY');
  if(member.role==='pending') return {db,member,settings:null,settingsVersion:0};
  let row=await db.prepare("SELECT * FROM kp_settings WHERE id='kitchen'").first<{data:string;version:number}>();
  if(!row) {
    const now=new Date().toISOString();
    const statements=seedMenus.map(r=>db.prepare(`INSERT OR IGNORE INTO kp_records(id,kind,data,version,archived,updated_at,updated_by,mutation_id)
      SELECT ?,?,?,1,0,?,'Public menu import',? WHERE NOT EXISTS(SELECT 1 FROM kp_settings WHERE id='kitchen')`)
      .bind(r.id,r.kind,JSON.stringify(r.data),now,'seed-'+r.id));
    statements.push(db.prepare("INSERT OR IGNORE INTO kp_settings(id,data,version) VALUES('kitchen',?,1)")
      .bind(JSON.stringify({name:'Queens Wharf Hotel',roles:DEFAULT_ROLES})));
    await db.batch(statements);
    row=await db.prepare("SELECT * FROM kp_settings WHERE id='kitchen'").first<{data:string;version:number}>();
  }
  if(!row) throw new KitchenError(503,'Kitchen settings are unavailable. Try again.');
  return {db,member,settings:normalizeSettings(JSON.parse(row.data) as KitchenSettings),settingsVersion:row.version};
}
export function requirePermission(ctx:Awaited<ReturnType<typeof context>>, permission:Permission) {
  if(!ctx.settings || !can(ctx.member.role,permission,ctx.settings.roles)) throw new KitchenError(403,'Your role cannot make this change. Ask your manager to update your permissions.');
}
export function routeError(error:unknown) {
  if(error instanceof KitchenError) return Response.json({error:error.message,...(error.code?{code:error.code}:{})},{status:error.status,headers:{'Cache-Control':'no-store'}});
  console.error('KitchenProof request failed:',error instanceof Error?error.name:'Unknown error');
  return Response.json({error:'The kitchen could not save or load this information. Your unsaved changes are still in the form. Please try again.'},{status:503,headers:{'Cache-Control':'no-store'}});
}
