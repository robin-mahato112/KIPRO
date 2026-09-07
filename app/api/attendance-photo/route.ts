import { env } from 'cloudflare:workers';
import { context,KitchenError,routeError } from '@/lib/kitchen-store';
import { readRoster } from '@/lib/roster-store';
export const dynamic='force-dynamic';
export async function GET(request:Request){try{const c=await context();if(!c.settings)throw new KitchenError(403,'Approval required.');const {data}=await readRoster(c),id=new URL(request.url).searchParams.get('id'),t=data.timesheets.find(t=>t.id===id),mine=data.people.find(p=>p.memberId===c.member.id);if(!t||(!['owner','manager'].includes(c.member.role)&&t.personId!==mine?.id))throw new KitchenError(403,'Only the employee or manager can open this attendance photo.');const file=t.attendancePhotoKey?await env.BUCKET?.get(t.attendancePhotoKey):null;if(!file)throw new KitchenError(404,'No attendance photo.');return new Response(file.body,{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});}catch(e){return routeError(e);}}
