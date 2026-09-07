import { rawDb,routeError } from '@/lib/kitchen-store';
export const dynamic='force-dynamic';
// Explicit public projection: never serialize recipe, supplier, ingredient cost,
// staff records or private operations notes into the customer experience.
export async function GET(){try{const rows=await rawDb().prepare("SELECT id,data FROM kp_records WHERE kind='menu' AND archived=0 AND json_extract(data,'$.status')='active' AND json_extract(data,'$.customerPublished')=1").all<{id:string;data:string}>();return Response.json({items:rows.results.map(r=>{const d=JSON.parse(r.data);return {id:r.id,name:d.name,description:d.description,collection:d.collection,category:d.category,price:d.price,available:d.available};})},{headers:{'Cache-Control':'no-store'}});}catch(e){return routeError(e);}}
