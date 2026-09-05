import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFile, mkdir } from 'node:fs/promises';
import { build } from 'esbuild';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Execute the actual API route with SQLite-backed D1 semantics and simulated
// dispatch identity headers. No production data or identity is used.
const database=new DatabaseSync(':memory:');
database.exec(await readFile(new URL('../drizzle/0000_mute_spitfire.sql',import.meta.url),'utf8'));
class Statement {
 constructor(sql,values=[]){this.sql=sql;this.values=values;}
 bind(...values){return new Statement(this.sql,values);}
 async first(){return database.prepare(this.sql).get(...this.values)??null;}
 async all(){return {results:database.prepare(this.sql).all(...this.values),success:true};}
 async run(){const r=database.prepare(this.sql).run(...this.values);return {success:true,meta:{changes:Number(r.changes)}};}
}
globalThis.kitchenTestEnv={DB:{prepare(sql){return new Statement(sql);},async batch(statements){database.exec('BEGIN');try{const results=[];for(const s of statements)results.push(await s.run());database.exec('COMMIT');return results;}catch(e){database.exec('ROLLBACK');throw e;}}}};
globalThis.kitchenTestHeaders=new Headers();
await mkdir('.sites-runtime/tests',{recursive:true});
const output=resolve('.sites-runtime/tests/kitchen-api.mjs');
await build({entryPoints:['app/api/kitchen/route.ts'],outfile:output,bundle:true,format:'esm',platform:'node',packages:'external',plugins:[{name:'test-platform',setup(b){
 b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'test'}));
 b.onResolve({filter:/^next\/headers$/},()=>({path:'headers',namespace:'test'}));
 b.onResolve({filter:/^next\/navigation$/},()=>({path:'navigation',namespace:'test'}));
 b.onLoad({filter:/.*/,namespace:'test'},a=>({loader:'js',contents:a.path==='env'?'export const env=globalThis.kitchenTestEnv;':a.path==='headers'?'export async function headers(){return globalThis.kitchenTestHeaders;}':'export function redirect(url){throw new Error("redirect:"+url);}'}));
}}]});
const {GET,POST}=await import(pathToFileURL(output).href);
const login=(id)=>{globalThis.kitchenTestHeaders=new Headers(id?{'oai-authenticated-user-id':id,'oai-authenticated-user-email':id+'@example.invalid'}:{});};
async function get(query=''){const r=await GET(new Request('https://kitchen.example/api/kitchen'+query));return {status:r.status,data:await r.json()};}
async function post(body,origin='https://kitchen.example'){const r=await POST(new Request('https://kitchen.example/api/kitchen',{method:'POST',headers:{'Content-Type':'application/json',origin},body:JSON.stringify(body)}));return {status:r.status,data:await r.json()};}

test('menu edits persist, roles are enforced, conflicts are rejected, and history restores safely',async()=>{
 login(null);assert.equal((await get()).status,401);
 login('owner');let s=(await get()).data;assert.equal(s.member.role,'owner');assert.equal(s.records.length,14);
 const original=s.records.find(r=>r.id==='qwh-menu-1');assert.equal(original.data.price,38);
 login('colleague');let pending=(await get()).data;assert.equal(pending.pending,true);assert.equal(pending.records,undefined);
 assert.equal((await post({action:'save',id:original.id,version:1,data:original.data})).status,403);
 login('owner');s=(await get()).data;const colleague=s.members.find(m=>m.id==='colleague');
 assert.equal((await post({action:'member',id:colleague.id,version:colleague.version,data:{role:'head_chef'}})).status,200);
 login('colleague');s=(await get()).data;assert.equal(s.member.role,'head_chef');
 assert.equal((await post({action:'member',id:'colleague',version:s.member.version,data:{role:'manager'}})).status,403);
 const changed={...original.data,price:39};
 assert.equal((await post({action:'save',id:original.id,version:1,data:changed})).status,200);
 assert.equal((await post({action:'save',id:original.id,version:1,data:{...changed,price:50}})).status,409);
 s=(await get()).data;let item=s.records.find(r=>r.id===original.id);assert.equal(item.data.price,39);assert.equal(item.version,2);
 assert.equal((await post({action:'save',id:item.id,version:2,data:{...changed,price:-10}})).status,400);
 let h=(await get('?history='+item.id)).data.history;assert.equal(h.length,2);assert.equal(h.find(v=>v.record_version===1).data.price,38);
 login('owner');s=(await get()).data;const settings=structuredClone(s.settings);settings.roles.head_chef.menu=false;
 assert.equal((await post({action:'settings',version:s.settingsVersion,data:settings})).status,200);
 assert.equal((await post({action:'settings',version:s.settingsVersion,data:settings})).status,409);
 login('colleague');assert.equal((await post({action:'save',id:item.id,version:2,data:changed})).status,403);
 login('owner');assert.equal((await post({action:'archive',id:item.id,version:2,archived:true})).status,200);
 s=(await get()).data;item=s.records.find(r=>r.id===original.id);assert.equal(item.archived,1);assert.equal(item.version,3);
 const initial=h.find(v=>v.record_version===1);
 assert.equal((await post({action:'restore',id:item.id,version:3,historyId:initial.id})).status,200);
 s=(await get()).data;item=s.records.find(r=>r.id===original.id);assert.equal(item.data.price,38);assert.equal(item.archived,0);assert.equal(item.version,4);
 h=(await get('?history='+item.id)).data.history;assert.equal(h.length,4);
 assert.equal((await post({action:'save',id:item.id,version:4,data:changed},'https://unrelated.example')).status,403);
 assert.equal((await post({action:'member',id:'owner',version:1,data:{role:'staff'}})).status,403);
 const task={name:'Review draft prices',station:'Pass',assignee:'Head chef',dueDate:'',priority:'normal',status:'open',notes:'Check the current kitchen menu.'};
 const created=await post({action:'save',kind:'task',data:task});assert.equal(created.status,200);
 s=(await get()).data;const m=s.members.find(m=>m.id==='colleague');
 assert.equal((await post({action:'member',id:m.id,version:m.version,data:{role:'staff'}})).status,200);
 login('colleague');s=(await get()).data;assert.equal(s.member.role,'staff');
 assert.equal((await post({action:'save',id:created.data.id,version:1,data:{...task,status:'done'}})).status,200);
 assert.equal((await get()).data.records.find(r=>r.id===created.data.id).data.status,'done');
 assert.equal((await post({action:'save',id:item.id,version:4,data:changed})).status,403);
 assert.equal(s.records.length,15);
});
