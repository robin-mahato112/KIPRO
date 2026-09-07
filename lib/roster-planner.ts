import { inWeek,hours,shiftIssues,type RosterData,type Shift } from './roster-model';
export function planAssignments(data:RosterData,week:string){
 const shifts=data.shifts.map(s=>({...s})),assignments:{shiftId:string;personId:string}[]=[],unfilled:string[]=[];
 for(const s of shifts.filter(s=>s.status==='draft'&&!s.personId&&inWeek(s,week)).sort((a,b)=>a.start.localeCompare(b.start))){
 const totals=(id:string)=>shifts.filter(x=>x.personId===id&&x.status!=='cancelled'&&inWeek(x,week)).reduce((n,x)=>n+hours(x.start,x.end,x.breakMinutes),0);
 const candidates=data.people.filter(p=>p.active&&(p.stations??[]).includes(s.station)&&totals(p.id)+hours(s.start,s.end,s.breakMinutes)<=p.targetHours&&!shiftIssues({...s,personId:p.id},{...data,shifts}).length).sort((a,b)=>totals(a.id)/a.targetHours-totals(b.id)/b.targetHours||a.name.localeCompare(b.name));
 if(candidates[0]){s.personId=candidates[0].id;assignments.push({shiftId:s.id,personId:s.personId});}else unfilled.push(s.id);
 }return {assignments,unfilled};
}
export function assignedShift(s:Shift,personId:string):Shift{return {...s,personId,revision:s.revision+1,updatedAt:new Date().toISOString()};}
