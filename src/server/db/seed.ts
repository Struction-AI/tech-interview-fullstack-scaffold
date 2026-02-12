/**
 * Seed script: create and update a canvas (example usage of canvas API).
 *
 * Run: pnpm db:seed
 * (Loads .env from project root automatically. Ensure migrations are applied: pnpm db:push or pnpm db:migrate)
 */
import "./load-env";

import { DEFAULT_USER_ID } from "~/constants";
import { createCaller } from "~/server/api/root";
import { createTRPCContext } from "~/server/api/trpc";
import type { CanvasContent } from "~/types/canvas";

async function main() {
  const ctx = await createTRPCContext({ headers: new Headers() });
  const caller = createCaller(ctx);

  const userId = DEFAULT_USER_ID;

  // --- Create canvas ---
  const created = await caller.canvas.create({
    userId,
    name: "Example canvas",
    width: 1200,
    height: 800,
  });
  console.log("Created canvas:", created.id, created.name);

  const id = created.id;

  // --- Update metadata ---
  const updated = await caller.canvas.update({
    id,
    userId,
    name: "Updated example canvas",
  });
  console.log("Updated canvas name:", updated.name);

  // --- Update content: couple of each type + line segment with terminator options (bullet, arrow, reverse arrow, square, none) ---
  const content: CanvasContent = {
    objects: [
      // --- SQUARES (2) ---
      {
        id: "obj-square-1",
        type: "SQUARE",
        x: 80,
        y: 80,
        zOrder: 0,
        width: 100,
        height: 70,
        fillColor: "#e0e0e0",
        strokeColor: "#333",
        strokeWidth: 2,
      },
      {
        id: "obj-square-2",
        type: "SQUARE",
        x: 220,
        y: 90,
        zOrder: 1,
        width: 90,
        height: 90,
        fillColor: "#fff3e0",
        strokeColor: "#e65100",
        strokeWidth: 1,
      },
      // --- CIRCLES (2) ---
      {
        id: "obj-circle-1",
        type: "CIRCLE",
        x: 400,
        y: 120,
        zOrder: 2,
        width: 80,
        height: 80,
        fillColor: "#e8f5e9",
        strokeColor: "#2e7d32",
        strokeWidth: 2,
      },
      {
        id: "obj-circle-2",
        type: "CIRCLE",
        x: 520,
        y: 140,
        zOrder: 3,
        width: 100,
        height: 60,
        strokeColor: "#0066cc",
        strokeWidth: 2,
      },
      // --- LINE SEGMENT: both ends have terminator options (none, bullet, arrow, reverse arrow, square) ---
      {
        id: "obj-line-none-none",
        type: "LINE",
        x: 100,
        y: 280,
        x2: 250,
        y2: 280,
        zOrder: 4,
        strokeColor: "#555",
        strokeWidth: 2,
        startTerminator: "none",
        endTerminator: "none",
      },
      {
        id: "obj-line-bullet-arrow",
        type: "LINE",
        x: 100,
        y: 320,
        x2: 250,
        y2: 320,
        zOrder: 5,
        strokeColor: "#1565c0",
        strokeWidth: 2,
        startTerminator: "bullet",
        endTerminator: "arrow",
      },
      {
        id: "obj-line-reverseArrow-square",
        type: "LINE",
        x: 100,
        y: 360,
        x2: 250,
        y2: 360,
        zOrder: 6,
        strokeColor: "#c62828",
        strokeWidth: 2,
        startTerminator: "reverseArrow",
        endTerminator: "square",
      },
      {
        id: "obj-line-arrow-arrow",
        type: "LINE",
        x: 100,
        y: 400,
        x2: 250,
        y2: 400,
        zOrder: 7,
        strokeColor: "#2e7d32",
        strokeWidth: 2,
        startTerminator: "arrow",
        endTerminator: "arrow",
      },
      {
        id: "obj-line-square-none",
        type: "LINE",
        x: 100,
        y: 440,
        x2: 250,
        y2: 440,
        zOrder: 8,
        strokeColor: "#6a1b9a",
        strokeWidth: 2,
        startTerminator: "square",
        endTerminator: "none",
      },
      // --- ARROWS (2) — use terminator fields for consistency ---
      {
        id: "obj-arrow-1",
        type: "ARROW",
        x: 320,
        y: 280,
        x2: 480,
        y2: 340,
        zOrder: 9,
        strokeColor: "#00838f",
        strokeWidth: 2,
        startTerminator: "none",
        endTerminator: "arrow",
      },
      {
        id: "obj-arrow-2",
        type: "ARROW",
        x: 500,
        y: 380,
        x2: 380,
        y2: 300,
        zOrder: 10,
        strokeColor: "#f9a825",
        strokeWidth: 3,
        startTerminator: "bullet",
        endTerminator: "arrow",
      },
      // --- TEXT (2) ---
      {
        id: "obj-text-1",
        type: "TEXT",
        x: 80,
        y: 500,
        zOrder: 11,
        text: "Label one",
        strokeColor: "#212121",
        strokeWidth: 0,
      },
      {
        id: "obj-text-2",
        type: "TEXT",
        x: 80,
        y: 530,
        zOrder: 12,
        text: "Label two",
        strokeColor: "#37474f",
      },
    ],
    interactions: [],
  };

  const withContent = await caller.canvas.updateContent({
    id,
    userId,
    content,
  });
  const updatedContent = withContent.content as CanvasContent;
  console.log(
    "Updated content:",
    updatedContent.objects.length,
    "objects",
  );

  // --- Fetch and log ---
  const fetched = await caller.canvas.getById({ id, userId });
  if (fetched) {
    console.log("Fetched canvas:", fetched.name);
    console.log("Objects:", JSON.stringify(fetched.content.objects, null, 2));
  }

  // --- List canvases for user ---
  const list = await caller.canvas.list({ userId, limit: 10 });
  console.log("List:", list.items.length, "canvas(es), nextCursor:", list.nextCursor);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
