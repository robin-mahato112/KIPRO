import { z } from 'zod';
import { instant, overlaps } from './roster-model';
export const tableSchema=z.object({id:z.string().min(1).max(180),name:z.string().trim().min(1).max(60),area:z.string().trim().min(1).max(60),seats:z.number().int().min(1).max(200),active:z.boolean()}).strict();
export const bookingSchema=z.object({id:z.string().min(1).max(180),name:z.string().trim().min(1).max(120),contact:z.string().trim().max(160),guests:z.number().int().min(1).max(200),start:z.string(),end:z.string(),tableId:z.string().max(180),status:z.enum(['requested','confirmed','seated','completed','cancelled','no_show','waitlist']),notes:z.string().trim().max(1500),source:z.enum(['phone','walk_in','website','other'])}).strict();
export type VenueTable=z.infer<typeof tableSchema>;
export type Booking=z.infer<typeof bookingSchema>;
export type BookingState={tables:VenueTable[];bookings:Booking[]};
export const occupies=(b:Booking)=>['confirmed','seated'].includes(b.status);
export function validateBooking(b:Booking,state:BookingState){
 const start=instant(b.start),end=instant(b.end);
 if(end<=start||(Date.parse(end)-Date.parse(start))>12*3600000)throw new Error('Choose a finish after arrival, within 12 hours.');
 if(!occupies(b))return;
 const table=state.tables.find(t=>t.id===b.tableId&&t.active);
 if(!table)throw new Error('Choose an active table before confirming or seating this booking.');
 if(b.guests>table.seats)throw new Error(`${table.name} seats ${table.seats}. Choose a larger table.`);
 if(state.bookings.some(x=>x.id!==b.id&&x.tableId===b.tableId&&occupies(x)&&overlaps({start:instant(x.start),end:instant(x.end)},{start,end})))throw new Error('This table already has a booking during that time.');
}
