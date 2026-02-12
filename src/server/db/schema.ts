// Example model schema from the Drizzle docs
// https://orm.drizzle.team/docs/sql-schema-declaration

import {
  index,
  integer,
  jsonb,
  pgTableCreator,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { defaultCanvasContent } from "~/types/canvas";

/**
 * This is an example of how to use the multi-project schema feature of Drizzle ORM. Use the same
 * database instance for multiple projects.
 *
 * @see https://orm.drizzle.team/docs/goodies#multi-project-schema
 */
export const createTable = pgTableCreator((name) => `excalidraw-ai_${name}`);

export const posts = createTable(
  "post",
  (d) => ({
    id: d.integer().primaryKey().generatedByDefaultAsIdentity(),
    name: d.varchar({ length: 256 }),
    createdAt: d
      .timestamp({ withTimezone: true })
      .$defaultFn(() => /* @__PURE__ */ new Date())
      .notNull(),
    updatedAt: d.timestamp({ withTimezone: true }).$onUpdate(() => new Date()),
  }),
  (t) => [index("name_idx").on(t.name)],
);

// ---------------------------------------------------------------------------
// Canvas (Excalidraw-style): one row per document, full content in JSONB
// ---------------------------------------------------------------------------

export const canvas = createTable(
  "canvas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("userId").notNull(),
    name: varchar("name", { length: 512 }),
    width: integer("width").notNull().default(1920),
    height: integer("height").notNull().default(1080),
    content: jsonb("content")
      .notNull()
      .$defaultFn(() => defaultCanvasContent),
    createdAt: timestamp("createdAt", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true }).$onUpdate(
      () => new Date(),
    ),
  },
  (t) => [index("canvas_user_id_idx").on(t.userId)],
);

// ---------------------------------------------------------------------------
// Message: per-canvas conversation (for agent later)
// ---------------------------------------------------------------------------

export const message = createTable("message", {
  id: uuid("id").primaryKey().defaultRandom(),
  canvasId: uuid("canvasId")
    .notNull()
    .references(() => canvas.id, { onDelete: "cascade" }),
  role: varchar("role", { length: 32 }).notNull(), // 'user' | 'assistant' | 'system'
  content: text("content").notNull(),
  createdAt: timestamp("createdAt", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
