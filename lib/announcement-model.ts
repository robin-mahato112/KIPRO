import { z } from 'zod';
export const announcementSchema=z.object({audience:z.enum(['all','kitchen','bar']),title:z.string().trim().min(1,'Add a title.').max(120),body:z.string().trim().min(1,'Write an announcement.').max(3000),pinned:z.boolean(),requireAck:z.boolean(),expiresAt:z.union([z.literal(''),z.string().regex(/^\d{4}-\d{2}-\d{2}$/)])}).strict();
export type AnnouncementInput=z.infer<typeof announcementSchema>;
export type Announcement={id:string;audience:AnnouncementInput['audience'];title:string;body:string;pinned:number;require_ack:number;expires_at:string|null;author_id:string;author_name:string;created_at:string;updated_at:string;acknowledged:boolean;ackCount:number};
