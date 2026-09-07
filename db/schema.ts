import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
export const members = sqliteTable('kp_members', {
 id: text('id').primaryKey(), email: text('email').notNull(), name: text('name').notNull(),
 role: text('role').notNull(), version: integer('version').notNull().default(1), joinedAt: text('joined_at').notNull(),
});
export const settings = sqliteTable('kp_settings', {
 id: text('id').primaryKey(), data: text('data').notNull(), version: integer('version').notNull().default(1),
});
export const records = sqliteTable('kp_records', {
 id: text('id').primaryKey(), kind: text('kind').notNull(), data: text('data').notNull(),
 version: integer('version').notNull().default(1), archived: integer('archived').notNull().default(0),
 updatedAt: text('updated_at').notNull(), updatedBy: text('updated_by').notNull(), mutationId: text('mutation_id').notNull(),
}, t => [index('idx_kp_records_kind_archived').on(t.kind,t.archived)]);
export const history = sqliteTable('kp_history', {
 id: text('id').primaryKey(), recordId: text('record_id').notNull(), kind: text('kind').notNull(),
 title: text('title').notNull(), action: text('action').notNull(), data: text('data').notNull(),
 archived: integer('archived').notNull(), recordVersion: integer('record_version').notNull(),
 actorId: text('actor_id').notNull(), actorName: text('actor_name').notNull(), at: text('at').notNull(),
}, t => [index('idx_kp_history_record_at').on(t.recordId,t.at),index('idx_kp_history_at').on(t.at)]);

// The venue revision serializes multi-record roster changes. JSON keeps the
// typed workflow payload with each record; indexed columns serve lookups.
export const rosterState = sqliteTable('kp_roster_state', {
 id:text('id').primaryKey(), version:integer('version').notNull().default(1), mutationId:text('mutation_id').notNull(),
});
export const rosterRecords = sqliteTable('kp_roster_records', {
 id:text('id').primaryKey(), kind:text('kind').notNull(), data:text('data').notNull(),
 memberId:text('member_id'), updatedAt:text('updated_at').notNull(),
}, t=>[index('idx_kp_roster_records_kind').on(t.kind),uniqueIndex('idx_kp_roster_records_member').on(t.memberId)]);
export const rosterAudit = sqliteTable('kp_roster_audit', {
 id:text('id').primaryKey(), entityId:text('entity_id').notNull(), action:text('action').notNull(), data:text('data').notNull(),
 actorId:text('actor_id').notNull(), actorName:text('actor_name').notNull(), at:text('at').notNull(),
}, t=>[index('idx_kp_roster_audit_at').on(t.at)]);

export const staffProfiles = sqliteTable('kp_staff_profiles', {
 personId:text('person_id').primaryKey(), photoKey:text('photo_key'), pinSalt:text('pin_salt'), pinHash:text('pin_hash'),
 pinFailures:integer('pin_failures').notNull().default(0), pinLockedUntil:text('pin_locked_until'), updatedAt:text('updated_at').notNull(),
});
export const announcements = sqliteTable('kp_announcements', {
 id:text('id').primaryKey(), audience:text('audience').notNull(), title:text('title').notNull(), body:text('body').notNull(),
 imageKey:text('image_key'), pinned:integer('pinned').notNull().default(0), requireAck:integer('require_ack').notNull().default(0),
 expiresAt:text('expires_at'), authorId:text('author_id').notNull(), authorName:text('author_name').notNull(),
 createdAt:text('created_at').notNull(), updatedAt:text('updated_at').notNull(),
}, t=>[index('idx_kp_announcements_created').on(t.createdAt)]);
export const announcementReads = sqliteTable('kp_announcement_reads', {
 announcementId:text('announcement_id').notNull(), memberId:text('member_id').notNull(), readAt:text('read_at').notNull(),
}, t=>[uniqueIndex('idx_kp_announcement_reads_unique').on(t.announcementId,t.memberId),index('idx_kp_announcement_reads_member').on(t.memberId)]);
export const bookingState=sqliteTable('kp_booking_state',{id:text('id').primaryKey(),data:text('data').notNull(),version:integer('version').notNull().default(1),mutationId:text('mutation_id').notNull()});
export const bookingAudit=sqliteTable('kp_booking_audit',{id:text('id').primaryKey(),action:text('action').notNull(),actorId:text('actor_id').notNull(),at:text('at').notNull(),data:text('data').notNull()});
export const invoices=sqliteTable('kp_invoices',{id:text('id').primaryKey(),fileKey:text('file_key').notNull(),filename:text('filename').notNull(),mime:text('mime').notNull(),fileHash:text('file_hash').notNull(),data:text('data').notNull(),status:text('status').notNull().default('draft'),version:integer('version').notNull().default(1),supplierKey:text('supplier_key'),numberKey:text('number_key'),mutationId:text('mutation_id').notNull(),createdAt:text('created_at').notNull(),updatedAt:text('updated_at').notNull()},t=>[uniqueIndex('idx_invoice_hash').on(t.fileHash),uniqueIndex('idx_invoice_supplier_number').on(t.supplierKey,t.numberKey)]);

export const albums=sqliteTable('kp_albums',{id:text('id').primaryKey(),title:text('title').notNull(),day:text('day').notNull(),department:text('department').notNull(),authorId:text('author_id').notNull(),createdAt:text('created_at').notNull()});
export const photos=sqliteTable('kp_photos',{id:text('id').primaryKey(),albumId:text('album_id').notNull(),fileKey:text('file_key').notNull(),mime:text('mime').notNull(),caption:text('caption').notNull(),authorId:text('author_id').notNull(),authorName:text('author_name').notNull(),createdAt:text('created_at').notNull()},t=>[index('idx_photos_album').on(t.albumId)]);
