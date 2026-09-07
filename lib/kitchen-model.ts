import { z } from 'zod';
export const KINDS = ['menu','ingredient','supplier','task'] as const;
export type Kind = typeof KINDS[number];
export const ROLES = ['owner','manager','head_chef','supervisor','staff','kiosk','pending'] as const;
export type Role = typeof ROLES[number];
export const ROLE_NAMES: Record<Role,string> = {owner:'Owner',manager:'Manager',head_chef:'Head chef',supervisor:'Supervisor',staff:'Team member',kiosk:'Staff-room kiosk',pending:'Awaiting approval'};
export const PERMISSIONS = ['menu','ingredient','supplier','task','roster','timesheet','home','team'] as const;
export type Permission = typeof PERMISSIONS[number];
export type Permissions = Record<Permission,boolean>;
export const DEFAULT_ROLES: Record<string,Permissions> = {
 manager:{menu:true,ingredient:true,supplier:true,task:true,roster:true,timesheet:true,home:true,team:true},
 head_chef:{menu:true,ingredient:true,supplier:false,task:true,roster:true,timesheet:false,home:true,team:false},
 supervisor:{menu:false,ingredient:false,supplier:false,task:true,roster:false,timesheet:false,home:true,team:false},
 staff:{menu:false,ingredient:false,supplier:false,task:true,roster:false,timesheet:false,home:false,team:false},
};
// Add permissions to older saved settings without changing existing choices.
export function normalizeSettings(settings:KitchenSettings):KitchenSettings {
 return {...settings,roles:Object.fromEntries(Object.entries(DEFAULT_ROLES).map(([role,defaults])=>[role,{...defaults,...settings.roles[role]}]))};
}
export function can(role: Role, permission: Permission, roles: Record<string,Permissions>) {
 if(role==='owner') return true;
 if((role==='pending'||role==='kiosk')) return false;
 return roles[role]?.[permission] === true;
}
const short = z.string().trim().max(180);
const name = z.string().trim().min(1,'Enter a name.').max(120);
const notes = z.string().trim().max(4000);
const money = z.number().finite().min(0).max(100000);
export const menuSchema=z.object({name,collection:name,category:name,description:notes,price:money,portion:short,recipe:notes,allergens:short,allergensVerified:z.boolean(),available:z.boolean(),customerPublished:z.boolean().optional(),status:z.enum(['draft','active']),source:z.string().url().startsWith('https://www.queenswharfhotel.com.au/').max(180).optional()}).strict().refine(d=>!d.allergensVerified || d.allergens.length>0,{message:'Add verified allergen information before marking it checked.',path:['allergens']});
export const ingredientSchema=z.object({name,unit:z.enum(['kg','g','L','mL','each','case']),cost:money,packSize:short,supplier:short,allergens:short,notes}).strict();
export const supplierSchema=z.object({name,contact:short,email:z.union([z.literal(''),z.string().email().max(180)]),phone:short,deliveryDays:short,notes}).strict();
export const taskSchema=z.object({name,station:short,assignee:short,dueDate:z.union([z.literal(''),z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]),priority:z.enum(['normal','high']),status:z.enum(['open','in_progress','done']),notes}).strict();
export const schemas={menu:menuSchema,ingredient:ingredientSchema,supplier:supplierSchema,task:taskSchema};
export type MenuData=z.infer<typeof menuSchema>;
export type IngredientData=z.infer<typeof ingredientSchema>;
export type SupplierData=z.infer<typeof supplierSchema>;
export type TaskData=z.infer<typeof taskSchema>;
export type RecordData = MenuData|IngredientData|SupplierData|TaskData;
export interface KitchenRecord {id:string;kind:Kind;data:RecordData;version:number;archived:number;updated_at:string;updated_by:string}
export interface Member {id:string;email:string;name:string;role:Role;version:number}
export interface KitchenSettings {name:string;roles:Record<string,Permissions>}
export interface HistoryEntry {id:string;record_id:string;kind:Kind|'settings'|'member';title:string;action:string;data:RecordData;archived:number;record_version:number;actor_name:string;at:string}
export const newRecord=(kind:Kind):RecordData=>({
 menu:{name:'',collection:'Bistro',category:'Mains',description:'',price:0,portion:'',recipe:'',allergens:'',allergensVerified:false,available:true,status:'draft'},
 ingredient:{name:'',unit:'kg',cost:0,packSize:'',supplier:'',allergens:'',notes:''},
 supplier:{name:'',contact:'',email:'',phone:'',deliveryDays:'',notes:''},
 task:{name:'',station:'Kitchen',assignee:'',dueDate:'',priority:'normal',status:'open',notes:''},
} as Record<Kind,RecordData>)[kind];
