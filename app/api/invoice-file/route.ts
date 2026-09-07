import { env } from 'cloudflare:workers';
import { invoiceContext } from '../invoices/route';
import { KitchenError,routeError } from '@/lib/kitchen-store';
export const dynamic='force-dynamic';
export async function GET(request:Request){try{const c=await invoiceContext(),id=new URL(request.url).searchParams.get('id')??'',row=await c.db.prepare('SELECT file_key,mime FROM kp_invoices WHERE id=?').bind(id).first<{file_key:string;mime:string}>();if(!row||!env.BUCKET)throw new KitchenError(404,'Invoice file not found.');const file=await env.BUCKET.get(row.file_key);if(!file)throw new KitchenError(404,'Invoice file not found.');return new Response(file.body,{headers:{'Content-Type':row.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Disposition':'inline','Content-Security-Policy':"sandbox"}});}catch(e){return routeError(e);}}
