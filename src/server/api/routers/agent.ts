import { and, asc, eq } from "drizzle-orm";
import OpenAI from "openai";
import { z } from "zod";

import { CANVAS_AGENT_SYSTEM_PROMPT } from "~/server/agent/prompt";
import { createTRPCRouter, publicProcedure } from "~/server/api/trpc";
import { canvas as canvasTable } from "~/server/db/schema";
import { message as messageTable } from "~/server/db/schema";
import {
  canvasContentSchema,
  type CanvasContent,
} from "~/types/canvas";
import { env } from "~/env";

const openai = new OpenAI({ apiKey: env.OPENAI_API_KEY });

const MESSAGE_HISTORY_LIMIT = 20;

function extractJsonFromResponse(content: string): unknown {
  const trimmed = content.trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("No JSON object found in model response");
  }
  return JSON.parse(trimmed.slice(start, end + 1)) as unknown;
}

export const agentRouter = createTRPCRouter({
  sendMessage: publicProcedure
    .input(
      z.object({
        canvasId: z.string().uuid(),
        userId: z.string().min(1),
        message: z.string().min(1),
        selectedObjectIds: z.array(z.string()).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // 1. Load canvas and verify ownership
      const [canvasRow] = await ctx.db
        .select()
        .from(canvasTable)
        .where(
          and(
            eq(canvasTable.id, input.canvasId),
            eq(canvasTable.userId, input.userId),
          ),
        )
        .limit(1);
      if (!canvasRow) {
        throw new Error("Canvas not found or not owned by user");
      }
      const content = canvasRow.content as CanvasContent;
      const parsedContent = canvasContentSchema.safeParse(content);
      if (!parsedContent.success) {
        throw new Error("Invalid canvas content in database");
      }
      const currentContent = parsedContent.data;

      // 2. Load recent messages for conversation context
      const messages = await ctx.db.query.message.findMany({
        where: eq(messageTable.canvasId, input.canvasId),
        orderBy: [asc(messageTable.createdAt)],
        columns: { role: true, content: true },
      });
      const recentMessages = messages.slice(-MESSAGE_HISTORY_LIMIT);

      // 3. Build user message for this turn (include canvas snapshot + selection)
      const contextParts: string[] = [
        "Current canvas content (JSON):",
        JSON.stringify(currentContent),
      ];
      if (
        input.selectedObjectIds &&
        input.selectedObjectIds.length > 0
      ) {
        contextParts.push(
          `Currently selected object IDs: ${input.selectedObjectIds.join(", ")}. Prefer editing these when the user refers to "the square", "this", "selected", etc.`,
        );
      }
      contextParts.push(`User message: ${input.message}`);

      const userMessageContent = contextParts.join("\n\n");

      // 4. Build messages for OpenAI
      const openaiMessages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] =
        [
          { role: "system", content: CANVAS_AGENT_SYSTEM_PROMPT },
          ...recentMessages.map(
            (m) =>
              ({
                role: m.role as "user" | "assistant" | "system",
                content: m.content,
              }) as OpenAI.Chat.Completions.ChatCompletionMessageParam,
          ),
          { role: "user", content: userMessageContent },
        ];

      // 5. Call OpenAI GPT-4
      const completion = await openai.chat.completions.create({
        model: "gpt-4o",
        messages: openaiMessages,
        response_format: { type: "json_object" },
      });

      const rawContent = completion.choices[0]?.message?.content;
      if (!rawContent) {
        throw new Error("Empty response from OpenAI");
      }

      let parsed: unknown;
      try {
        parsed = typeof rawContent === "string" ? JSON.parse(rawContent) : rawContent;
      } catch {
        parsed = extractJsonFromResponse(rawContent);
      }

      const updatedContent = canvasContentSchema.safeParse(parsed);
      if (!updatedContent.success) {
        throw new Error(
          "OpenAI returned invalid canvas content: " +
            updatedContent.error.message,
        );
      }

      // 6. Persist user message
      const [userMsg] = await ctx.db
        .insert(messageTable)
        .values({
          canvasId: input.canvasId,
          role: "user",
          content: input.message,
        })
        .returning();
      if (!userMsg) throw new Error("Failed to save user message");

      // 7. Persist assistant message (short summary)
      const assistantContent = "I've updated the canvas based on your request.";
      const [assistantMsg] = await ctx.db
        .insert(messageTable)
        .values({
          canvasId: input.canvasId,
          role: "assistant",
          content: assistantContent,
        })
        .returning();
      if (!assistantMsg) throw new Error("Failed to save assistant message");

      // 8. Update canvas content
      const [updatedCanvas] = await ctx.db
        .update(canvasTable)
        .set({ content: updatedContent.data as typeof content })
        .where(
          and(
            eq(canvasTable.id, input.canvasId),
            eq(canvasTable.userId, input.userId),
          ),
        )
        .returning();
      if (!updatedCanvas) {
        throw new Error("Failed to update canvas content");
      }

      const parsedCanvasContent = canvasContentSchema.safeParse(
        updatedCanvas.content,
      );
      const canvasWithContent = {
        ...updatedCanvas,
        content: parsedCanvasContent.success
          ? parsedCanvasContent.data
          : currentContent,
      };

      return {
        assistantMessage: assistantMsg,
        canvas: canvasWithContent,
      };
    }),
});
