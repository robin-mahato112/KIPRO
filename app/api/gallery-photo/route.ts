import { env } from 'cloudflare:workers';
import { galleryContext } from '../gallery/route';
import { KitchenError,routeError } from '@/lib/kitchen-store';
export const dynamic='force-dynamic';
export async function GET(request:Request){try{const c=await galleryContext(),id=new URL(request.url).searchParams.get('id')??'';const row=await c.db.prepare('SELECT p.file_key,p.mime,a.department FROM kp_photos p JOIN kp_albums a ON a.id=p.album_id WHERE p.id=?').bind(id).first<{file_key:string;mime:string;department:string}>();if(!row||c.department&&c.department!==row.department)throw new KitchenError(404,'Photo not found.');const file=await env.BUCKET?.get(row.file_key);if(!file)throw new KitchenError(404,'Photo unavailable.');return new Response(file.body,{headers:{'Content-Type':row.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});}catch(e){return routeError(e);}}
