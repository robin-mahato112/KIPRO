import { z } from 'zod';
export const invoiceLine=z.object({description:z.string().trim().min(1).max(180),quantity:z.number().finite().positive().max(100000),unit:z.enum(['kg','g','L','mL','each','case']),unitPrice:z.number().finite().min(0).max(100000),packSize:z.string().trim().max(180),ingredientId:z.string().max(180)}).strict();
export const invoiceSchema=z.object({supplier:z.string().trim().min(1).max(120),number:z.string().trim().min(1).max(100),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),dueDate:z.string().max(10),tax:z.number().finite().min(0).max(1000000),total:z.number().finite().min(0).max(10000000),lines:z.array(invoiceLine).min(1).max(100),notes:z.string().max(4000),ocrText:z.string().max(60000)}).strict();
export type InvoiceData=z.infer<typeof invoiceSchema>;
export type Invoice={id:string;filename:string;mime:string;status:'draft'|'approved';data:Partial<InvoiceData>;version:number;created_at:string;updated_at:string};
export const lineCents=(l:z.infer<typeof invoiceLine>)=>Math.round(l.quantity*l.unitPrice*100);
export const calculatedTotal=(d:Pick<InvoiceData,'lines'|'tax'>)=>(d.lines.reduce((sum,l)=>sum+lineCents(l),0)+Math.round(d.tax*100))/100;
export function validateInvoice(d:InvoiceData){if(Math.abs(Math.round(calculatedTotal(d)*100)-Math.round(d.total*100))>1)throw new Error('Line amounts plus tax do not match the invoice total. Review quantities, prices and tax before approval.');if(!Number.isFinite(Date.parse(d.date+'T12:00:00Z'))||new Date(d.date+'T12:00:00Z').toISOString().slice(0,10)!==d.date)throw new Error('Enter a valid invoice date.');}
// Deliberately conservative: text is evidence for review, never approval.
export function suggestInvoice(text:string):Partial<InvoiceData>{
 const number=text.match(/invoice\s*(?:no\.?|number|#|:)\s*[:#]?\s*([A-Z0-9-]+)/i)?.[1]??'';
 const total=text.match(/(?:grand\s+total|total\s+(?:due|amount)|amount\s+due)\s*[:$\s]*([\d,]+\.\d{2})/i)?.[1];
 const lines:InvoiceData['lines']=[];
 for(const line of text.split('\n')){const m=line.trim().match(/^(.{2,100}?)\s+(\d+(?:\.\d+)?)\s+(kg|g|L|mL|each|case)\s+\$?(\d+\.\d{2})(?:\s+\$?\d+\.\d{2})?$/i);if(m){const unit={kg:'kg',g:'g',l:'L',ml:'mL',each:'each',case:'case'}[m[3].toLowerCase()] as InvoiceData['lines'][number]['unit'];lines.push({description:m[1],quantity:Number(m[2]),unit,unitPrice:Number(m[4]),packSize:'',ingredientId:''});}}
 return {number,total:total?Number(total.replaceAll(',','')):0,lines,ocrText:text.slice(0,60000)};
}
