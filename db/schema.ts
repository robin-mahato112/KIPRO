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
