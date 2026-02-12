import { asc, eq } from "drizzle-orm";
import { z } from "zod";

import { createTRPCRouter, publicProcedure } from "~/server/api/trpc";
import { message as messageTable } from "~/server/db/schema";

export const conversationsRouter = createTRPCRouter({
  list: publicProcedure
    .input(
      z.object({
        canvasId: z.string().uuid(),
        limit: z.number().int().min(1).max(100).default(50),
      }),
    )
    .query(async ({ ctx, input }) => {
      const rows = await ctx.db.query.message.findMany({
        where: eq(messageTable.canvasId, input.canvasId),
        orderBy: [asc(messageTable.createdAt)],
        limit: input.limit,
      });
      return { items: rows };
    }),
});
