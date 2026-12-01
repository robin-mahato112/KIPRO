import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFile, readdir, mkdir } from 'node:fs/promises';
import { build } from 'esbuild';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const db=new DatabaseSync(':memory:');
for(const file of (await readdir('drizzle')).filter(f=>f.endsWith('.sql')).sort())db.exec(await readFile('drizzle/'+file,'utf8'));
class Statement {constructor(sql,values=[]){this.sql=sql;this.values=values;}bind(...values){return new Statement(this.sql,values);}async first(){return db.prepare(this.sql).get(...this.values)??null;}async all(){return {results:db.prepare(this.sql).all(...this.values),success:true};}async run(){const statement=db.prepare(this.sql);if(statement.columns().length)return {...await this.all(),meta:{changes:0}};const result=statement.run(...this.values);return {success:true,results:[],meta:{changes:Number(result.changes)}};}}
globalThis.kiproV2Env={DB:{prepare(sql){return new Statement(sql);},async batch(statements){db.exec('BEGIN');try{const values=[];for(const statement of statements)values.push(await statement.run());db.exec('COMMIT');return values;}catch(error){db.exec('ROLLBACK');throw error;}}},BUCKET:{}};
globalThis.kiproV2Headers=new Headers();
await mkdir('.sites-runtime/tests',{recursive:true});
const plugins=[{name:'test-platform',setup(builder){builder.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'test'}));builder.onResolve({filter:/^next\/headers$/},()=>({path:'headers',namespace:'test'}));builder.onResolve({filter:/^next\/navigation$/},()=>({path:'navigation',namespace:'test'}));builder.onLoad({filter:/.*/,namespace:'test'},args=>({loader:'js',contents:args.path==='env'?'export const env=globalThis.kiproV2Env;':args.path==='headers'?'export async function headers(){return globalThis.kiproV2Headers;}':'export function redirect(url){throw new Error("redirect:"+url);}'}));}}];
async function bundle(entry,name){const output=resolve('.sites-runtime/tests/'+name+'.mjs');await build({entryPoints:[entry],outfile:output,bundle:true,format:'esm',platform:'node',packages:'external',plugins});return import(pathToFileURL(output).href);}
const kitchen=await bundle('app/api/kitchen/route.ts','v2-kitchen'),roster=await bundle('app/api/roster/route.ts','v2-roster'),profile=await bundle('app/api/profile/route.ts','v2-profile'),kiosk=await bundle('app/api/kiosk/route.ts','v2-kiosk'),announcements=await bundle('app/api/announcements/route.ts','v2-announcements'),model=await bundle('lib/roster-model.ts','v2-roster-model');
const login=id=>{globalThis.kiproV2Headers=new Headers({'oai-authenticated-user-id':id,'oai-authenticated-user-email':id+'@example.invalid'});};
const request=(path,body)=>new Request('https://kitchen.example'+path,{method:'POST',headers:{'Content-Type':'application/json',origin:'https://kitchen.example'},body:JSON.stringify(body)});

test('KIPRO v2 announcements, staff PIN and kiosk clock persist safely',async()=>{
 login('owner');await kitchen.GET(new Request('https://kitchen.example/api/kitchen'));
 let rosterState=await (await roster.GET()).json();
 const person={name:'Alex Cook',memberId:'owner',job:'Chef',active:true,targetHours:32,availability:model.defaultAvailability()};
 const added=await roster.POST(request('/api/roster',{action:'person',version:rosterState.version,data:person}));assert.equal(added.status,200);const personId=(await added.json()).id;
 const setPin=await profile.POST(request('/api/profile',{action:'set_pin',personId,pin:'2468'}));assert.equal(setPin.status,200);
 const kioskState=await (await kiosk.GET()).json();assert.equal(kioskState.people.length,1);assert.equal(kioskState.people[0].name,'Alex Cook');
 const wrong=await kiosk.POST(request('/api/kiosk',{personId,pin:'0000',event:'in',version:kioskState.version,shiftId:null}));assert.equal(wrong.status,401);
 const clockIn=await kiosk.POST(request('/api/kiosk',{personId,pin:'2468',event:'in',version:kioskState.version,shiftId:null}));assert.equal(clockIn.status,200);
 const refreshed=await (await kiosk.GET()).json();assert.equal(refreshed.people[0].working.onBreak,false);
 const clockOut=await kiosk.POST(request('/api/kiosk',{personId,pin:'2468',event:'out',version:refreshed.version,shiftId:null}));assert.equal(clockOut.status,200);
 const created=await announcements.POST(request('/api/announcements',{action:'save',data:{audience:'kitchen',title:'Function prep',body:'Prep the upstairs function before 4 pm.',pinned:true,requireAck:true,expiresAt:''}}));assert.equal(created.status,200);const postId=(await created.json()).id;
 let feed=await (await announcements.GET()).json();assert.equal(feed.announcements[0].title,'Function prep');assert.equal(feed.announcements[0].acknowledged,0);
 const ack=await announcements.POST(request('/api/announcements',{action:'ack',id:postId}));assert.equal(ack.status,200);feed=await (await announcements.GET()).json();assert.equal(feed.announcements[0].acknowledged,1);assert.equal(feed.announcements[0].ackCount,1);
});

const reservations=await bundle('app/api/reservations/route.ts','v3-reservations'),planner=await bundle('lib/roster-planner.ts','v3-planner');
test('reservation capacity, collision, stale writes, audit and guest privacy',async()=>{
 login('owner');let state=await (await reservations.GET()).json();
 const table={id:'table-test',name:'Bistro 1',area:'Bistro',seats:4,active:true};
 const post=(action,data,version)=>reservations.POST(request('/api/reservations',{action,data,version}));
 assert.equal((await post('table',table,state.version)).status,200);
 state=await (await reservations.GET()).json();
 const booking={id:'booking-test',name:'Test Guest',contact:'test@example.invalid',guests:4,start:'2026-10-12T18:00',end:'2026-10-12T19:30',tableId:table.id,status:'confirmed',notes:'Test booking only',source:'phone'};
 assert.equal((await post('booking',booking,state.version)).status,200);
 assert.equal((await post('booking',{...booking,name:'Stale edit'},state.version)).status,409);
 state=await (await reservations.GET()).json();
 assert.equal((await post('booking',{...booking,id:'overlap'},state.version)).status,409);
 assert.equal((await post('booking',{...booking,id:'oversized',guests:5,start:'2026-10-12T20:00',end:'2026-10-12T21:00'},state.version)).status,409);
 assert.equal((await post('booking',{...booking,id:'adjacent',start:booking.end,end:'2026-10-12T21:00'},state.version)).status,200);
 state=await (await reservations.GET()).json();
 assert.equal((await post('table',{...table,seats:2},state.version)).status,409);
 assert.equal((await post('booking',{...booking,status:'cancelled'},state.version)).status,200);
 state=await (await reservations.GET()).json();
 assert.equal((await post('booking',{...booking,id:'replacement'},state.version)).status,200);
 assert.ok(db.prepare('SELECT count(*) AS n FROM kp_booking_audit').get().n>=5);
 login('unapproved');assert.equal((await reservations.GET()).status,403);
 db.prepare("UPDATE kp_members SET role='staff' WHERE id='unapproved'").run();
 assert.equal((await reservations.GET()).status,403);
 assert.equal((await post('booking',booking,state.version)).status,403);
 globalThis.kiproV2Headers=new Headers();assert.equal((await reservations.GET()).status,401);
});
test('draft assignment suggestions check qualifications, target hours, overlaps and leave',()=>{
 const start=model.instant('2026-10-12T10:00'),end=model.instant('2026-10-12T16:00');
 const person={id:'chef',name:'Chef',memberId:null,job:'Chef',active:true,targetHours:8,stations:['Kitchen'],availability:model.defaultAvailability()};
 const shift={id:'shift-a',personId:null,start,end,station:'Kitchen',breakMinutes:0,status:'draft',coverOpen:false,revision:1,notes:'',updatedAt:start};
 const data={people:[person],shifts:[shift,{...shift,id:'shift-b'}],requests:[],timesheets:[]};
 assert.equal(planner.planAssignments(data,'2026-10-12').assignments.length,1);
 assert.equal(planner.planAssignments({...data,people:[{...person,stations:[]}]},'2026-10-12').assignments.length,0);
 assert.equal(planner.planAssignments({...data,people:[{...person,targetHours:5}]},'2026-10-12').assignments.length,0);
 assert.equal(planner.planAssignments({...data,requests:[{kind:'leave',status:'approved',personId:'chef',start,end}]},'2026-10-12').assignments.length,0);
 assert.equal(planner.planAssignments({...data,shifts:[{...shift,status:'published'}]},'2026-10-12').assignments.length,0);
});
test('auto-fill API persists only reviewed-version drafts and enforces manager access',async()=>{
 login('owner');let s=await (await roster.GET()).json();
 const save=async(action,data)=>{const r=await roster.POST(request('/api/roster',{action,data,version:s.version}));s=await (await roster.GET()).json();return r;};
 const added=await save('person',{name:'Qualified chef',memberId:null,job:'Chef',active:true,targetHours:30,stations:['Grill'],availability:model.defaultAvailability()});assert.equal(added.status,200);
 await save('shift',{personId:null,station:'Grill',start:'2026-11-02T10:00',end:'2026-11-02T16:00',breakMinutes:30,notes:''});
 const prior=s.version;assert.equal((await save('auto_fill',{week:'2026-11-02'})).status,200);
 assert.equal(s.shifts.find(x=>model.dayOf(x.start)==='2026-11-02').status,'draft');
 assert.ok(s.shifts.find(x=>model.dayOf(x.start)==='2026-11-02').personId);
 assert.equal((await roster.POST(request('/api/roster',{action:'auto_fill',data:{week:'2026-11-02'},version:prior}))).status,409);
 login('unapproved');assert.equal((await roster.POST(request('/api/roster',{action:'auto_fill',data:{week:'2026-11-02'},version:s.version}))).status,403);
});


const invoices=await bundle('app/api/invoices/route.ts','v4-invoices'),invoiceFile=await bundle('app/api/invoice-file/route.ts','v4-invoice-file'),onboarding=await bundle('app/api/onboarding/route.ts','v4-onboarding'),customerMenu=await bundle('app/api/customer-menu/route.ts','v4-customer-menu');
const files=new Map();
globalThis.kiproV2Env.BUCKET={async put(key,body,options){files.set(key,{body,httpMetadata:options.httpMetadata});},async get(key){return files.get(key)??null;},async delete(key){files.delete(key);}};
test('invoice originals, duplicate prevention, reviewed atomic imports and restricted access',async()=>{
 login('owner');
 const upload=async()=>{const form=new FormData();form.set('file',new File(['%PDF-1.4 synthetic fixture'], 'test-invoice.pdf',{type:'application/pdf'}));return invoices.POST(new Request('https://kitchen.example/api/invoices',{method:'POST',headers:{origin:'https://kitchen.example'},body:form}));};
 const uploaded=await upload();assert.equal(uploaded.status,200);const {id}=await uploaded.json();assert.equal(files.size,1);
 const duplicate=await (await upload()).json();assert.equal(duplicate.id,id);assert.equal(duplicate.duplicate,true);assert.equal(files.size,1);
 const data={supplier:'Synthetic Test Supplier',number:'TEST-104',date:'2026-09-06',dueDate:'',tax:6,total:66,lines:[{description:'Synthetic chicken',quantity:5,unit:'kg',unitPrice:12,packSize:'1 kg',ingredientId:''}],notes:'Test data only',ocrText:'TEST-104'};
 const post=(action,version,d=data,reviewed=true)=>invoices.POST(request('/api/invoices',{action,id,version,data:d,reviewed}));
 assert.equal((await post('approve',1,{...data,total:99})).status,400);
 assert.equal((await post('approve',1,data,false)).status,400);
 assert.equal((await post('save',1)).status,200);
 assert.equal((await post('approve',1)).status,409);
 assert.equal((await post('approve',2)).status,200);
 assert.equal((await post('approve',3)).status,409);
 assert.equal(db.prepare("SELECT count(*) n FROM kp_records WHERE id=?").get('supplier-'+id).n,1);
 assert.equal(db.prepare("SELECT count(*) n FROM kp_records WHERE id=?").get('ingredient-'+id+'-0').n,1);
 assert.equal(db.prepare("SELECT status FROM kp_invoices WHERE id=?").get(id).status,'approved');
 const staffId='invoice-test-staff';
 login(staffId);
 const pending=await (await kitchen.GET(new Request('https://kitchen.example/api/kitchen'))).json();
 assert.equal(pending.pending,true);
 login('owner');
 const approval=await kitchen.POST(request('/api/kitchen',{action:'member',id:staffId,version:pending.member.version,data:{role:'staff'}}));
 assert.equal(approval.status,200);
 login(staffId);
 assert.equal((await invoices.GET()).status,403);
 assert.equal((await invoiceFile.GET(new Request('https://kitchen.example/api/invoice-file?id='+id))).status,403);
 const privateList=await kitchen.GET(new Request('https://kitchen.example/api/kitchen?kind=supplier'));assert.equal(privateList.status,200);assert.ok((await privateList.json()).records.every(r=>['menu','task'].includes(r.kind)));
});
test('bulk roster copy, time adjustment, atomic conflict rejection and stale edits',async()=>{
 login('owner');let state=await (await roster.GET()).json();
 const personId=state.people.find(p=>p.memberId==='owner').id;
 const post=async(action,data,version=state.version)=>{const r=await roster.POST(request('/api/roster',{action,data,version}));state=await (await roster.GET()).json();return r;};
 const create=await post('shift',{personId,station:'Kitchen',start:'2026-12-07T10:00',end:'2026-12-07T16:00',breakMinutes:30,notes:''});assert.equal(create.status,200);const id=(await create.json()).id;
 const before=state.version;assert.equal((await post('bulk_shift',{mode:'copy',ids:[id],date:'2026-12-08'})).status,200);
 const copied=state.shifts.find(s=>model.dayOf(s.start)==='2026-12-08');assert.equal(copied.status,'draft');assert.equal(model.localTime(copied.start).slice(11),'10:00');
 assert.equal((await post('bulk_shift',{mode:'adjust',ids:[id,copied.id],minutes:30})).status,200);
 assert.equal(model.localTime(state.shifts.find(s=>s.id===id).start).slice(11),'10:30');
 const stable=state.version;assert.equal((await post('bulk_shift',{mode:'move',ids:[id],date:'2026-12-08'})).status,409);assert.equal(state.version,stable);assert.equal(model.dayOf(state.shifts.find(s=>s.id===id).start),'2026-12-07');
 assert.equal((await post('bulk_shift',{mode:'adjust',ids:[id],minutes:30},before)).status,409);
 login('unapproved');assert.equal((await roster.POST(request('/api/roster',{action:'bulk_shift',version:state.version,data:{mode:'adjust',ids:[id],minutes:30}}))).status,403);
});
test('kiosk setup resets legacy PIN without duplicating staff and throttles incorrect PINs',async()=>{
 login('owner');const before=await (await roster.GET()).json(),personId=before.people.find(p=>p.memberId==='owner').id;
 db.prepare("UPDATE kp_staff_profiles SET pin_hash='legacy-hash' WHERE person_id=?").run(personId);
 assert.equal((await (await onboarding.GET()).json()).pinReady,false);
 const issued=await onboarding.POST(request('/api/onboarding',{action:'issue_pin',personId}));assert.equal(issued.status,200);assert.match((await issued.json()).issuedPin,/^\d{4}$/);
 db.prepare("UPDATE kp_staff_profiles SET pin_hash='legacy-hash' WHERE person_id=?").run(personId);
 const reset=await onboarding.POST(request('/api/onboarding',{name:'Alex Cook',job:'Chef',pin:'3579'}));assert.equal(reset.status,200);
 assert.equal((await (await roster.GET()).json()).people.length,before.people.length);
 assert.equal((await (await onboarding.GET()).json()).pinReady,true);
 const state=await (await kiosk.GET()).json();
 for(let i=0;i<5;i++)assert.equal((await kiosk.POST(request('/api/kiosk',{personId,pin:'0000',event:'in',version:state.version}))).status,401);
 assert.equal((await kiosk.POST(request('/api/kiosk',{personId,pin:'3579',event:'in',version:state.version}))).status,429);
 await onboarding.POST(request('/api/onboarding',{name:'Alex Cook',job:'Chef',pin:'3579'}));
 assert.equal((await kiosk.POST(request('/api/kiosk',{personId,pin:'3579',event:'in',version:state.version,shiftId:'missing-shift'}))).status,409);
});
test('customer menu contains only active dishes and never private recipes or costs',async()=>{
 const insert=(id,status)=>db.prepare("INSERT INTO kp_records(id,kind,data,version,archived,updated_at,updated_by,mutation_id) VALUES(?,'menu',?,1,0,'2026-09-06','test',?)").run(id,JSON.stringify({name:'Synthetic dish',status,customerPublished:true,description:'Guest description',category:'Mains',collection:'Bistro',price:20,available:true,recipeNotes:'PRIVATE RECIPE',supplier:'PRIVATE SUPPLIER',cost:10}),id);
 insert('active-test','active');insert('draft-test','draft');globalThis.kiproV2Headers=new Headers();
 const response=await customerMenu.GET();assert.equal(response.status,200);const data=await response.json();assert.ok(data.items.some(i=>i.id==='active-test'));assert.ok(!data.items.some(i=>i.id==='draft-test'));assert.doesNotMatch(JSON.stringify(data),/PRIVATE|recipeNotes|"cost"/);
});

const gallery=await bundle('app/api/gallery/route.ts','v5-gallery'),galleryPhoto=await bundle('app/api/gallery-photo/route.ts','v5-gallery-photo'),enquiries=await bundle('app/api/enquiries/route.ts','v5-enquiries');
test('department scope prevents head chef reading or changing bar staff',async()=>{
 login('owner');let state=await (await roster.GET()).json();
 const added=await roster.POST(request('/api/roster',{action:'person',version:state.version,data:{name:'Test bar staff',job:'Bar staff',department:'bar',memberId:null,targetHours:20,maxHours:25,active:true,stations:['Main Bar'],availability:model.defaultAvailability()}}));assert.equal(added.status,200);const id=(await added.json()).id;
 login('head-chef-test');await kitchen.GET(new Request('https://kitchen.example/api/kitchen'));db.prepare("UPDATE kp_members SET role='head_chef' WHERE id='head-chef-test'").run();state=await (await roster.GET()).json();assert.equal(state.departmentAccess,'kitchen');assert.ok(!state.people.some(p=>p.id===id));
 const denied=await roster.POST(request('/api/roster',{action:'shift',version:state.version,data:{personId:null,station:'Main Bar',start:'2026-12-20T10:00',end:'2026-12-20T16:00',breakMinutes:30,notes:''}}));assert.equal(denied.status,403);
});
test('dated galleries persist photos and restrict access by department',async()=>{
 login('owner');const a=await gallery.POST(request('/api/gallery',{title:'Test kitchen album',day:'2026-09-06',department:'kitchen'}));assert.equal(a.status,200);const album=(await a.json()).id;const b=await gallery.POST(request('/api/gallery',{title:'Test bar album',day:'2026-09-06',department:'bar'}));assert.equal(b.status,200);const bar=(await b.json()).id;
 const form=new FormData();form.set('album',album);form.set('caption','Synthetic fixture');form.set('file',new File([new Uint8Array([255,216,255,217])],'test.jpg',{type:'image/jpeg'}));const uploaded=await gallery.POST(new Request('https://kitchen.example/api/gallery',{method:'POST',headers:{origin:'https://kitchen.example'},body:form}));assert.equal(uploaded.status,200);const photo=(await uploaded.json()).id;
 login('head-chef-test');const list=await (await gallery.GET()).json();assert.ok(list.albums.some(a=>a.id===album));assert.ok(!list.albums.some(a=>a.id===bar));assert.equal((await galleryPhoto.GET(new Request('https://kitchen.example/api/gallery-photo?id='+photo))).status,200);
 assert.equal((await gallery.POST(request('/api/gallery',{title:'Not allowed',day:'2026-09-06',department:'bar'}))).status,403);
});
test('dedicated kiosk account cannot open operations or gallery and customer enquiries persist',async()=>{
 login('kiosk-test');await kitchen.GET(new Request('https://kitchen.example/api/kitchen'));db.prepare("UPDATE kp_members SET role='kiosk' WHERE id='kiosk-test'").run();const clock=await (await kiosk.GET()).json(),personId=clock.people.find(p=>p.name==='Alex Cook').id,photo='data:image/jpeg;base64,/9j/2Q==';
 assert.equal((await kiosk.POST(request('/api/kiosk',{personId,pin:'3579',event:'in',version:clock.version}))).status,400);
 assert.equal((await kiosk.POST(request('/api/kiosk',{personId,pin:'3579',event:'in',photo,version:clock.version}))).status,200);
 const working=await (await kiosk.GET()).json();assert.equal((await kiosk.POST(request('/api/kiosk',{personId,pin:'3579',event:'out',version:working.version}))).status,400);
 assert.equal((await kiosk.POST(request('/api/kiosk',{personId,pin:'3579',event:'out',photo,version:working.version}))).status,200);
 assert.equal((await kitchen.GET(new Request('https://kitchen.example/api/kitchen'))).status,403);assert.equal((await roster.GET()).status,403);assert.equal((await invoices.GET()).status,403);assert.equal((await gallery.GET()).status,403);
 login('owner');const times=(await (await roster.GET()).json()).timesheets,latest=times.find(t=>t.personId===personId&&t.clockOutPhotoKey);assert.ok(latest?.clockInPhotoKey);assert.ok(latest?.clockOutPhotoKey);
 login('owner');const saved=await enquiries.POST(request('/api/enquiries',{kind:'booking',name:'Synthetic guest',email:'guest@example.invalid',phone:'',date:'2026-10-12T18:00',guests:2,message:'Test request only'}));assert.equal(saved.status,200);assert.ok((await saved.json()).reference);assert.equal((await enquiries.GET()).status,200);
 login('unapproved');assert.equal((await enquiries.GET()).status,403);
});
