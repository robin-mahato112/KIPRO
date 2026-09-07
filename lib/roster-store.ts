import { context, KitchenError } from './kitchen-store';
import { departmentOf,personDepartment } from './roster-model';
import type { Person, RosterData, RosterRequest, Shift, Timesheet } from './roster-model';

export type RosterContext=Awaited<ReturnType<typeof context>>;
export type RosterEntity=Person|Shift|RosterRequest|Timesheet;
export type RosterChange={kind:'person'|'shift'|'request'|'timesheet';record:RosterEntity};
type Row={id:string;kind:RosterChange['kind'];data:string};
export async function readRoster(c:RosterContext):Promise<{data:RosterData;version:number}> {
 await c.db.prepare("INSERT OR IGNORE INTO kp_roster_state(id,version,mutation_id) VALUES('venue',1,'initial')").run();
 // D1 batches are transactional, including reads: the revision and rows describe
 // the same snapshot, even if another manager is editing at this moment.
 const result=await c.db.batch([
  c.db.prepare("SELECT version FROM kp_roster_state WHERE id='venue'"),
  c.db.prepare('SELECT id,kind,data FROM kp_roster_records'),
 ]);
 const rows=result[1].results as Row[];
 const ofKind=<T>(kind:Row['kind'])=>rows.filter(r=>r.kind===kind).map(r=>JSON.parse(r.data) as T);
 const state=result[0].results[0] as {version:number};
 const data={people:ofKind<Person>('person'),shifts:ofKind<Shift>('shift'),requests:ofKind<RosterRequest>('request'),timesheets:ofKind<Timesheet>('timesheet')};
 if(c.member.role==='head_chef'){data.people=data.people.filter(p=>personDepartment(p)==='kitchen');const ids=new Set(data.people.map(p=>p.id));data.shifts=data.shifts.filter(s=>departmentOf(s.station)==='kitchen');data.requests=data.requests.filter(r=>ids.has(r.personId));data.timesheets=data.timesheets.filter(t=>ids.has(t.personId));}
 return {version:Number(state.version),data};
}
export async function commitRoster(c:RosterContext,version:number,changes:RosterChange[],action:string,now:string) {
 if(c.member.role==='head_chef'&&changes.some(x=>x.kind==='person'?personDepartment(x.record as Person)!=='kitchen':x.kind==='shift'?departmentOf((x.record as Shift).station)!=='kitchen':false))throw new KitchenError(403,'Head chefs manage the kitchen department only.');
 if(!changes.length)throw new KitchenError(400,'There are no changes to save.');
 const token=crypto.randomUUID();
 const guard="EXISTS(SELECT 1 FROM kp_roster_state WHERE id='venue' AND mutation_id=?)";
 const steps=[c.db.prepare(`UPDATE kp_roster_state SET version=version+1,mutation_id=? WHERE id='venue' AND version=?
  AND EXISTS(SELECT 1 FROM kp_members WHERE id=? AND version=?)
  AND EXISTS(SELECT 1 FROM kp_settings WHERE id='kitchen' AND version=?)`)
  .bind(token,version,c.member.id,c.member.version,c.settingsVersion)];
 for(const {kind,record} of changes){
  steps.push(c.db.prepare(`INSERT INTO kp_roster_records(id,kind,data,member_id,updated_at)
   SELECT ?,?,?,?,? WHERE ${guard}
   ON CONFLICT(id) DO UPDATE SET data=excluded.data,member_id=excluded.member_id,updated_at=excluded.updated_at`)
   .bind(record.id,kind,JSON.stringify(record),kind==='person'?(record as Person).memberId:null,now,token));
 }
 steps.push(c.db.prepare(`INSERT INTO kp_roster_audit(id,entity_id,action,data,actor_id,actor_name,at)
  SELECT ?,?,?,?,?,?,? WHERE ${guard}`)
  .bind(token,changes[0].record.id,action,JSON.stringify({version:version+1,changes}),c.member.id,c.member.name,now,token));
 const result=await c.db.batch(steps);
 if(!result[0].meta.changes)throw new KitchenError(409,'The roster or your permissions changed. Refresh, review the latest details and try again.','STALE_ROSTER');
 return version+1;
}
