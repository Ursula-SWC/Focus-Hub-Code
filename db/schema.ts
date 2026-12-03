import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const sourceImports = sqliteTable("source_imports", { id: text("id").primaryKey(), payload: text("payload").notNull(), importedAt: text("imported_at").notNull() });

export const entries = sqliteTable("entries", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  status: text("status").notNull(),
  payload: text("payload").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [index("entries_status_kind_idx").on(table.status, table.kind)]);

export const auditLog = sqliteTable("audit_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  entryId: text("entry_id").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [
  index("audit_log_created_idx").on(table.createdAt, table.id),
  index("audit_log_action_created_idx").on(table.action, table.createdAt, table.id),
]);
