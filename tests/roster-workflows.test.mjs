import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFile, readdir, mkdir } from 'node:fs/promises';
import { build } from 'esbuild';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Actual route handlers against transactional SQLite, with only Sites identity
// and the D1 binding substituted. No production accounts or data are touched.
const db=new DatabaseSync(':memory:');
for(const file of (await readdir('drizzle')).filter(f=>f.endsWith('.sql')).sort())db.exec(await readFile('drizzle/'+file,'utf8'));
class Statement {
 constructor(sql,values=[]){this.sql=sql;this.values=values;}
 bind(...values){return new Statement(this.sql,values);}
 async first(){return db.prepare(this.sql).get(...this.values)??null;}
 async all(){return {results:db.prepare(this.sql).all(...this.values),success:true};}
 async run(){const stmt=db.prepare(this.sql);if(stmt.columns().length)return {...await this.all(),meta:{changes:0}};const r=stmt.run(...this.values);return {success:true,results:[],meta:{changes:Number(r.changes)}};}
}
globalThis.kitchenTestEnv={DB:{prepare(sql){return new Statement(sql);},async batch(statements){db.exec('BEGIN');try{const rows=[];for(const s of statements)rows.push(await s.run());db.exec('COMMIT');return rows;}catch(e){db.exec('ROLLBACK');throw e;}}}};
globalThis.kitchenTestHeaders=new Headers();
const RealDate=Date;let now='2026-09-07T00:00:00.000Z';
globalThis.Date=class extends RealDate {constructor(...args){super(...(args.length?args:[now]));}static now(){return RealDate.parse(now);}};
await mkdir('.sites-runtime/tests',{recursive:true});
const plugins=[{name:'test-platform',setup(b){
 b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'test'}));
 b.onResolve({filter:/^next\/headers$/},()=>({path:'headers',namespace:'test'}));
 b.onResolve({filter:/^next\/navigation$/},()=>({path:'navigation',namespace:'test'}));
 b.onLoad({filter:/.*/,namespace:'test'},a=>({loader:'js',contents:a.path==='env'?'export const env=globalThis.kitchenTestEnv;':a.path==='headers'?'export async function headers(){return globalThis.kitchenTestHeaders;}':'export function redirect(url){throw new Error("redirect:"+url);}'}));
}}];
async function bundle(entry,name){const out=resolve('.sites-runtime/tests/'+name+'.mjs');await build({entryPoints:[entry],outfile:out,bundle:true,format:'esm',platform:'node',packages:'external',plugins});return import(pathToFileURL(out).href);}
const kitchen=await bundle('app/api/kitchen/route.ts','roster-kitchen-api'),roster=await bundle('app/api/roster/route.ts','roster-api'),model=await bundle('lib/roster-model.ts','roster-model');
const login=id=>{globalThis.kitchenTestHeaders=new Headers(id?{'oai-authenticated-user-id':id,'oai-authenticated-user-email':id+'@example.invalid'}:{});};
async function read(){const r=await roster.GET();return {status:r.status,data:await r.json()};}
async function post(body,{version,origin='https://kitchen.example'}={}){if(version===undefined)version=(await read()).data.version;const r=await roster.POST(new Request('https://kitchen.example/api/roster',{method:'POST',headers:{'Content-Type':'application/json',origin},body:JSON.stringify({...body,version})}));return {status:r.status,data:await r.json()};}
async function ok(body,options){const r=await post(body,options);assert.equal(r.status,200,JSON.stringify(r));return r.data;}
const person=(name,memberId)=>({name,memberId,job:'Chef',active:true,targetHours:38,availability:model.defaultAvailability()});
const shift=(personId,start='2026-09-14T10:00',end='2026-09-14T16:00')=>({personId,start,end,station:'Grill',breakMinutes:30,notes:'Lunch service'});
async function approveAccount(account,role='staff'){
 login(account);await kitchen.GET(new Request('https://kitchen.example/api/kitchen'));login('owner');
 const s=await (await kitchen.GET(new Request('https://kitchen.example/api/kitchen'))).json(),m=s.members.find(m=>m.id===account);
 const r=await kitchen.POST(new Request('https://kitchen.example/api/kitchen',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'member',id:m.id,version:m.version,data:{role}})}));assert.equal(r.status,200);
}

test('Newcastle time conversion preserves overnight work and handles DST boundaries',()=>{
 assert.equal(model.instant('2026-09-14T10:00'),'2026-09-14T00:00:00.000Z');
 assert.equal(model.instant('2026-10-05T10:00'),'2026-10-04T23:00:00.000Z');
 assert.equal(model.hours(model.instant('2026-10-03T22:00'),model.instant('2026-10-04T04:00'),30),4.5);
 assert.throws(()=>model.instant('2026-10-04T02:30'),/does not exist/);
 assert.throws(()=>model.instant('2027-04-04T02:30'),/occurs twice/);
 assert.throws(()=>model.instant('2026-02-30T10:00'),/valid date/);
 const availability=model.defaultAvailability();availability[1].off=true;
 assert.equal(model.available({availability},{start:model.instant('2026-09-14T22:00'),end:model.instant('2026-09-15T01:00')}),false);
 assert.equal(model.weekOf('2026-09-13'),'2026-09-07');
});

test('roster permissions, conflict checks, cover, leave, timesheets and transactional saves',async t=>{
 let ownerId,aliceId,bobId,shiftId,openId,claimId,leaveId,timesheetId;
 await t.test('existing settings remain compatible; accounts are explicitly linked and private data is filtered',async()=>{
  login(null);assert.equal((await read()).status,401);
  login('owner');const initial=await read();assert.equal(initial.status,200);assert.equal(initial.data.people.length,0);
  // Simulate the previously deployed role settings, without new permissions.
  const row=db.prepare("SELECT data FROM kp_settings WHERE id='kitchen'").get(),settings=JSON.parse(row.data);
  for(const role of Object.values(settings.roles)){delete role.roster;delete role.timesheet;}
  db.prepare("UPDATE kp_settings SET data=? WHERE id='kitchen'").run(JSON.stringify(settings));
  await approveAccount('alice');await approveAccount('bob');await approveAccount('chef','head_chef');
  ownerId=(await ok({action:'person',data:person('Owner','owner')})).id;
  aliceId=(await ok({action:'person',data:person('Alice','alice')})).id;
  bobId=(await ok({action:'person',data:person('Bob','bob')})).id;
  assert.equal((await post({action:'person',data:person('Duplicate Alice','alice')})).status,409);
  login('alice');const own=(await read()).data;assert.equal(own.myPersonId,aliceId);assert.ok(own.people.find(p=>p.id===aliceId).availability);assert.equal(own.people.find(p=>p.id===bobId).availability,undefined);assert.equal(own.people.find(p=>p.id===bobId).memberId,undefined);
  assert.equal((await post({action:'person',data:person('Fake staff',null)})).status,403);
  assert.equal((await post({action:'availability',id:bobId,data:{availability:model.defaultAvailability()}})).status,403);
  login('pending');assert.equal((await read()).status,403);
  login('chef');const chef=(await read()).data;assert.equal(chef.manageRoster,true);assert.equal(chef.manageTimesheets,false);
  assert.equal((await post({action:'person',data:person('Account takeover','owner')})).status,403);
 });
 await t.test('draft shifts are hidden, overlaps rejected, and stale writes leave no partial changes',async()=>{
  login('owner');const version=(await read()).data.version;
  shiftId=(await ok({action:'shift',data:shift(aliceId)},{version})).id;
  assert.equal((await post({action:'shift',data:shift(bobId)},{version})).status,409);
  assert.equal((await read()).data.shifts.length,1);
  assert.equal((await post({action:'shift',data:shift(aliceId,'2026-09-14T15:00','2026-09-14T18:00')})).status,409);
  assert.equal((await post({action:'shift',data:shift(aliceId,'2026-09-14T16:00','2026-09-14T15:00')})).status,400);
  login('alice');assert.equal((await read()).data.shifts.length,0);assert.equal((await post({action:'publish',data:{week:'2026-09-14'}})).status,403);
  login('owner');await ok({action:'publish',data:{week:'2026-09-14'}});
  login('alice');assert.equal((await read()).data.shifts[0].status,'published');
  login('owner');const before=(await read()).data;
  // Simulate an intervening write after the snapshot read, before the CAS batch.
  const originalBatch=globalThis.kitchenTestEnv.DB.batch;
  globalThis.kitchenTestEnv.DB.batch=async statements=>{
   if(statements[0].sql.startsWith('UPDATE kp_roster_state'))db.prepare("UPDATE kp_roster_state SET version=version+1 WHERE id='venue'").run();
   return originalBatch(statements);
  };
  assert.equal((await post({action:'shift',data:shift(bobId,'2026-09-15T10:00','2026-09-15T16:00')},{version:before.version})).status,409);
  globalThis.kitchenTestEnv.DB.batch=originalBatch;
  const after=(await read()).data;assert.equal(after.shifts.length,before.shifts.length);assert.equal(after.audit.length,before.audit.length);
 });
 await t.test('leave approval requires shifts to be reassigned and blocks future assignments',async()=>{
  login('alice');leaveId=(await ok({action:'leave',data:{personId:aliceId,start:'2026-09-14T00:00',end:'2026-09-15T00:00',reason:'Personal appointment'}})).id;
  login('bob');assert.equal((await read()).data.requests.length,0);
  login('owner');assert.equal((await post({action:'review_request',id:leaveId,data:{status:'approved',reviewNote:''}})).status,409);
  await ok({action:'shift',id:shiftId,data:shift(bobId)});
  await ok({action:'review_request',id:leaveId,data:{status:'approved',reviewNote:'Approved after cover arranged'}});
  assert.equal((await post({action:'shift',data:shift(aliceId)})).status,409);
  const unavailable=model.defaultAvailability();unavailable[1].off=true;
  login('alice');await ok({action:'availability',id:aliceId,data:{availability:unavailable}});
  login('owner');assert.equal((await post({action:'shift',data:shift(aliceId,'2026-09-15T10:00','2026-09-15T16:00')})).status,409);
  assert.equal((await post({action:'shift',data:shift(aliceId,'2026-09-21T22:00','2026-09-22T02:00')})).status,409);
 });
 await t.test('cover applications are approved atomically and stale applications cannot reassign a shift',async()=>{
  login('owner');openId=(await ok({action:'shift',data:shift(null,'2026-09-16T10:00','2026-09-16T16:00')})).id;await ok({action:'publish',data:{week:'2026-09-14'}});
  login('alice');claimId=(await ok({action:'claim',id:openId})).id;assert.equal((await read()).data.shifts.find(s=>s.id===openId).personId,null);
  assert.equal((await post({action:'review_request',id:claimId,data:{status:'approved',reviewNote:''}})).status,403);
  login('owner');await ok({action:'shift',id:openId,data:shift(null,'2026-09-16T11:00','2026-09-16T17:00')});
  assert.equal((await post({action:'review_request',id:claimId,data:{status:'approved',reviewNote:''}})).status,409);
  login('alice');claimId=(await ok({action:'claim',id:openId})).id;
  login('bob');const bobClaim=(await ok({action:'claim',id:openId})).id;
  login('owner');await ok({action:'review_request',id:claimId,data:{status:'approved',reviewNote:'Station checked'}});
  let s=(await read()).data;assert.equal(s.shifts.find(s=>s.id===openId).personId,aliceId);assert.equal(s.requests.find(r=>r.id===bobClaim).status,'cancelled');
  login('alice');await ok({action:'offer',id:openId,data:{open:true}});assert.equal((await read()).data.shifts.find(s=>s.id===openId).personId,aliceId);
  login('bob');const cover=(await ok({action:'claim',id:openId})).id;
  login('owner');await ok({action:'review_request',id:cover,data:{status:'approved',reviewNote:'Cover arranged'}});
  s=(await read()).data;assert.equal(s.shifts.find(s=>s.id===openId).personId,bobId);assert.equal(s.shifts.find(s=>s.id===openId).coverOpen,false);
 });
 await t.test('copying preserves local times across DST and rejects nonempty target weeks',async()=>{
  login('owner');await ok({action:'shift',data:shift(ownerId,'2026-09-28T10:00','2026-09-28T16:00')});
  await ok({action:'copy_week',data:{week:'2026-10-05'}});
  const copied=(await read()).data.shifts.find(s=>model.dayOf(s.start)==='2026-10-05');assert.equal(model.localTime(copied.start),'2026-10-05T10:00');assert.equal(copied.start,'2026-10-04T23:00:00.000Z');assert.equal(copied.status,'draft');
  assert.equal((await post({action:'copy_week',data:{week:'2026-10-05'}})).status,409);
  assert.equal((await post({action:'publish',data:{week:'2026-10-06'}})).status,400);
 });
 await t.test('clock and break events use server time; approvals protect recorded hours',async()=>{
  login('alice');now='2026-09-07T00:00:00.000Z';timesheetId=(await ok({action:'clock',data:{event:'in'}})).id;
  assert.equal((await post({action:'clock',data:{event:'in'}})).status,409);
  now='2026-09-07T02:00:00.000Z';await ok({action:'clock',data:{event:'break'}});
  now='2026-09-07T02:30:00.000Z';await ok({action:'clock',data:{event:'resume'}});
  now='2026-09-07T06:00:00.000Z';await ok({action:'clock',data:{event:'out'}});
  let entry=(await read()).data.timesheets.find(t=>t.id===timesheetId);assert.equal(entry.breakMinutes,30);assert.equal(model.hours(entry.start,entry.end,entry.breakMinutes),5.5);assert.equal(entry.status,'submitted');
  assert.equal((await post({action:'review_timesheet',id:timesheetId,data:{status:'approved',reviewNote:''}})).status,403);
  assert.equal((await post({action:'timesheet',data:{personId:bobId,start:'2026-09-06T10:00',end:'2026-09-06T16:00',breakMinutes:30,notes:''}})).status,403);
  login('bob');assert.equal((await read()).data.timesheets.length,0);
  login('owner');await ok({action:'review_timesheet',id:timesheetId,data:{status:'approved',reviewNote:'Checked'}});
  login('alice');const correction={personId:aliceId,start:'2026-09-07T10:00',end:'2026-09-07T15:30',breakMinutes:30,notes:'Corrected finish'};
  assert.equal((await post({action:'timesheet',id:timesheetId,data:correction})).status,409);
  login('owner');await ok({action:'review_timesheet',id:timesheetId,data:{status:'submitted',reviewNote:'Please correct finish'}});
  login('alice');await ok({action:'timesheet',id:timesheetId,data:correction});entry=(await read()).data.timesheets.find(t=>t.id===timesheetId);assert.equal(entry.status,'submitted');assert.equal(model.hours(entry.start,entry.end,entry.breakMinutes),5);
  assert.equal((await post({action:'timesheet',data:{...correction,start:'2026-09-07T12:00',end:'2026-09-07T14:00'}})).status,409);
  assert.equal((await post({action:'timesheet',data:{...correction,start:'2026-09-08T12:00',end:'2026-09-08T14:00'}})).status,400);
  login('owner');const current=(await read()).data;assert.ok(current.audit.some(a=>a.action.includes('Corrected timesheet')));
  const p=current.people.find(p=>p.id===bobId);const {id:pid,...personData}=p;
  assert.equal((await post({action:'person',id:pid,data:{...personData,active:false}})).status,409);
  assert.equal((await post({action:'shift',data:shift(null)},{origin:'https://unrelated.example'})).status,403);
 });
});
