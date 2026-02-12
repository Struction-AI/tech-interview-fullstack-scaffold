import { eq, and, desc } from "drizzle-orm";
import { z } from "zod";

import { createTRPCRouter, publicProcedure } from "~/server/api/trpc";
import { canvas as canvasTable } from "~/server/db/schema";
import {
  canvasContentSchema,
  defaultCanvasContent,
} from "~/types/canvas";

const userIdSchema = z.string().min(1);

export const canvasRouter = createTRPCRouter({
  create: publicProcedure
    .input(
      z.object({
        userId: userIdSchema,
        name: z.string().max(512).optional(),
        width: z.number().int().positive().optional(),
        height: z.number().int().positive().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [created] = await ctx.db
        .insert(canvasTable)
        .values({
          userId: input.userId,
          name: input.name,
          width: input.width ?? 1920,
          height: input.height ?? 1080,
          content: defaultCanvasContent,
        })
        .returning();
      if (!created) throw new Error("Failed to create canvas");
      return created;
    }),

  update: publicProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        userId: userIdSchema,
        name: z.string().max(512).optional(),
        width: z.number().int().positive().optional(),
        height: z.number().int().positive().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [updated] = await ctx.db
        .update(canvasTable)
        .set({
          ...(input.name !== undefined && { name: input.name }),
          ...(input.width !== undefined && { width: input.width }),
          ...(input.height !== undefined && { height: input.height }),
        })
        .where(
          and(
            eq(canvasTable.id, input.id),
            eq(canvasTable.userId, input.userId),
          ),
        )
        .returning();
      if (!updated) {
        throw new Error("Canvas not found or not owned by user");
      }
      return updated;
    }),

  updateContent: publicProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        userId: userIdSchema,
        content: canvasContentSchema,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [updated] = await ctx.db
        .update(canvasTable)
        .set({ content: input.content as typeof defaultCanvasContent })
        .where(
          and(
            eq(canvasTable.id, input.id),
            eq(canvasTable.userId, input.userId),
          ),
        )
        .returning();
      if (!updated) {
        throw new Error("Canvas not found or not owned by user");
      }
      return updated;
    }),

  delete: publicProcedure
    .input(z.object({ id: z.string().uuid(), userId: userIdSchema }))
    .mutation(async ({ ctx, input }) => {
      const [deleted] = await ctx.db
        .delete(canvasTable)
        .where(
          and(
            eq(canvasTable.id, input.id),
            eq(canvasTable.userId, input.userId),
          ),
        )
        .returning({ id: canvasTable.id });
      if (!deleted) {
        throw new Error("Canvas not found or not owned by user");
      }
      return { success: true };
    }),

  list: publicProcedure
    .input(
      z.object({
        userId: userIdSchema,
        limit: z.number().int().min(1).max(100).default(50),
        cursor: z.string().uuid().optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const rows = await ctx.db.query.canvas.findMany({
        where: eq(canvasTable.userId, input.userId),
        orderBy: [desc(canvasTable.updatedAt), desc(canvasTable.createdAt)],
        limit: input.limit + 1,
        columns: {
          id: true,
          userId: true,
          name: true,
          width: true,
          height: true,
          createdAt: true,
          updatedAt: true,
          // omit content to keep payloads small
        },
      });
      let nextCursor: string | undefined;
      if (rows.length > input.limit) {
        const next = rows.pop();
        nextCursor = next?.id;
      }
      return { items: rows, nextCursor };
    }),

  getById: publicProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        userId: userIdSchema.optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const row = await ctx.db.query.canvas.findFirst({
        where: eq(canvasTable.id, input.id),
      });
      if (!row) return null;
      if (input.userId !== undefined && row.userId !== input.userId) {
        return null;
      }
      const parsed = canvasContentSchema.safeParse(row.content);
      if (!parsed.success) {
        throw new Error("Invalid canvas content in database");
      }
      return { ...row, content: parsed.data };
    }),
});
