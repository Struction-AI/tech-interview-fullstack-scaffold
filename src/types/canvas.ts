import { z } from "zod";

const edgeSchema = z.enum(["right", "left", "top", "bottom"]);

const objectTypeSchema = z.enum([
  "SQUARE",
  "CIRCLE",
  "ARROW",
  "LINE",
  "TEXT",
]);

/** Line/arrow end cap: none, arrow (→), reverse arrow (←), bullet (●), square (■) */
export const lineTerminatorSchema = z.enum([
  "none",
  "arrow",
  "reverseArrow",
  "bullet",
  "square",
]);
export type LineTerminator = z.infer<typeof lineTerminatorSchema>;

const attachmentSchema = z.object({
  edge: edgeSchema,
  ratio: z.number().min(0).max(1),
});

const bindingSchema = z.object({
  objectId: z.string(),
  edge: edgeSchema,
  ratio: z.number().min(0).max(1),
});

export const canvasObjectSchema = z.object({
  id: z.string(),
  type: objectTypeSchema,
  x: z.number(),
  y: z.number(),
  zOrder: z.number(),
  width: z.number().optional(),
  height: z.number().optional(),
  x2: z.number().optional(),
  y2: z.number().optional(),
  text: z.string().optional(),
  fillColor: z.string().optional(),
  strokeColor: z.string().optional(),
  strokeWidth: z.number().optional(),
  /** Terminator at line start (LINE/ARROW only). Default: none */
  startTerminator: lineTerminatorSchema.optional(),
  /** Terminator at line end (LINE/ARROW only). Default: none; ARROW often uses "arrow" */
  endTerminator: lineTerminatorSchema.optional(),
  startBinding: bindingSchema.optional(),
  endBinding: bindingSchema.optional(),
});

export const interactionSchema = z.object({
  id: z.string(),
  object1Id: z.string(),
  object2Id: z.string(),
  type: z.enum(["CONNECTION", "SURROUNDING"]),
  object1Location: z.object({
    edge: edgeSchema,
    ratio: z.number().min(0).max(1),
  }),
  object2Location: z.object({
    edge: edgeSchema,
    ratio: z.number().min(0).max(1),
  }),
});

export const canvasContentSchema = z.object({
  objects: z.array(canvasObjectSchema),
  interactions: z.array(interactionSchema),
});

export type CanvasObject = z.infer<typeof canvasObjectSchema>;
export type Interaction = z.infer<typeof interactionSchema>;
export type CanvasContent = z.infer<typeof canvasContentSchema>;

export const defaultCanvasContent: CanvasContent = {
  objects: [],
  interactions: [],
};
