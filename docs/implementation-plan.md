# Struction — Implementation Plan

AI-native Excalidraw-style canvas with an in-app chat agent. This document clarifies and specifies everything that was vague or ambiguous in the original notes.

**Stack:** Next.js 15, tRPC 11, Drizzle ORM, React 19, Tailwind. Database: PostgreSQL (Neon).

**Out of scope (explicit):** Scaling, collaboration, grouping.

---

## Part 1: Backend & Data Models

### 1.1 Authentication & Tenancy

- **Current:** Auth is **not implemented**. We assume a **single user** for now.
- **Concrete:** Use the well-known user id **`DEFAULT_USER_ID`** (`"default-user"`) from `src/constants.ts` for all canvas operations. The canvas API still takes `userId` in the input; the client (and seed) pass this constant. No session, no User table, no login.
- **Later:** When adding auth, see **docs/auth-implementation-plan.md** for T3-consistent NextAuth + Drizzle; then switch to `ctx.session.user.id` and remove `userId` from inputs.

### 1.2 Data Models (Exact Schemas)

All tables use the existing Drizzle `createTable` / `pgTableCreator` pattern (e.g. prefix `excalidraw-ai_`).

#### Canvas (single table, full document in JSONB)

- **Purpose:** One document. All canvas data lives in one row: metadata (name, dimensions) in columns; **everything on the canvas** (objects, interactions) in a single PostgreSQL **JSONB** column.
- **Table columns:**
  - `id`: UUID or integer primary key (recommend **UUID** for easier client refs and future sharing).
  - `userId`: string (or integer FK to user table) — **required**, indexed.
  - `name`: string, optional (e.g. "System diagram").
  - `width`: number (integer), default e.g. 1920.
  - `height`: number (integer), default e.g. 1080.
  - **`content`**: **JSONB**, required. Holds the entire canvas document (see shape below). Default: `{ "objects": [], "interactions": [] }`.
  - `createdAt`, `updatedAt`: timestamps with timezone.

**No separate Object or Interaction tables.** All objects and interactions are stored inside `content`.

#### Shape of `content` (JSONB)

Validate with Zod on read/write. Structure:

```ts
{
  objects: Array<{
    id: string;           // UUID or nanoid, unique within this canvas
    type: "SQUARE" | "CIRCLE" | "ARROW" | "LINE" | "TEXT";
    x: number;            // anchor X in canvas units
    y: number;            // anchor Y in canvas units
    zOrder: number;       // 0 to high; higher = on top
    // Type-specific:
    width?: number;       // SQUARE, CIRCLE (ellipse), TEXT
    height?: number;     // SQUARE, CIRCLE (ellipse), TEXT
    x2?: number;         // LINE, ARROW end point
    y2?: number;         // LINE, ARROW end point
    text?: string;       // TEXT only
    fillColor?: string;  // e.g. hex
    strokeColor?: string;
    strokeWidth?: number;
    // Optional: for arrows that stick to elements (connectors)
    startBinding?: { objectId: string; edge: "right"|"left"|"top"|"bottom"; ratio: number };
    endBinding?:   { objectId: string; edge: "right"|"left"|"top"|"bottom"; ratio: number };
  }>;
  interactions: Array<{
    id: string;           // unique within this canvas
    object1Id: string;   // references objects[].id in same content
    object2Id: string;
    type: "CONNECTION" | "SURROUNDING";
    object1Location: { edge: "right" | "left" | "top" | "bottom"; ratio: number };
    object2Location: { edge: "right" | "left" | "top" | "bottom"; ratio: number };
  }>;
}
```

- **Object semantics:** Anchor (x, y): top-left for rects, **center for CIRCLE/ellipse** (use width/height for ellipse). New objects get `zOrder = max(existing) + 1`. LINE/ARROW use (x, y) and (x2, y2); when `startBinding`/`endBinding` are set, endpoints can be derived from bound objects on move. TEXT has `text` and optional width/height.
- **Interaction semantics:** `object1Location` / `object2Location` are attachment points as edge + ratio (0–1). IDs refer to `objects[].id` in the same `content`. App code must keep these references valid (no DB enforcement inside JSONB).
- **Why JSONB:** Single read/write for the whole canvas; no joins; Postgres can index/query inside JSONB if we need it later (e.g. GIN index on `content`). Application always loads/saves the full document; partial updates are done in app code (read → modify → write).

#### Data model assessment: basic Excalidraw

**Sufficient for a basic version:**

- **Shapes:** SQUARE, CIRCLE, LINE, ARROW, TEXT cover the core: boxes, circles/ellipses (use width ≠ height), lines, arrows, labels. Good.
- **Position & size:** (x, y) + width/height or (x2, y2) for lines; zOrder for stacking. Matches Excalidraw’s needs.
- **Styling:** fillColor, strokeColor, strokeWidth support “make the border green” and similar edits.
- **Single document in JSONB:** One read/write per save, no joins; simple and correct for a basic clone.

**Gaps / optional additions (add when needed):**

| Gap | Impact | Suggestion |
|-----|--------|------------|
| **Diamond** | Excalidraw has diamond shape | Add type `DIAMOND` (same as SQUARE but render as diamond); or skip for v1. |
| **Free draw** | Scribble / hand-drawn path | Add type `FREEDRAW` with `points: Array<{x,y}>`. Omit for minimal v1. |
| **Ellipse** | CIRCLE with width≠height | Treat CIRCLE as ellipse: use both width and height, render from center. No schema change; document that (width, height) define the bounding box. |
| **Text styling** | Font size, alignment | Add optional `fontSize`, `fontFamily`, `textAlign` to TEXT objects when you build the text UI. |
| **Arrow direction** | Start vs end arrowhead | Add optional `arrowheads?: 'none' \| 'end' \| 'start' \| 'both'` to LINE/ARROW (default ARROW = 'end', LINE = 'none'). |
| **Infinite canvas** | Excalidraw has no fixed size | For v1, fixed width/height is fine. Later: make width/height optional or use a large sentinel and clip viewport. |

**Connectors (arrows that stick to elements):** In Excalidraw, when you connect an arrow to a shape, moving the shape moves the arrow’s endpoint. Right now we have **Interactions** with type CONNECTION (object1Id, object2Id, attachment points) but no link to *which* arrow draws that connection. Two approaches:

- **A. Keep as-is:** CONNECTION interactions describe “object A is connected to object B at these points.” The UI (or agent) creates an ARROW object whose (x,y)–(x2,y2) match those points; when A or B moves, we recompute the arrow’s endpoints from the interaction. We must either (1) store the arrow’s id on the interaction (`arrowObjectId?`) so we know which shape to update, or (2) infer by matching arrow endpoints to interaction attachment points (fragile).
- **B. Bindings on the arrow (recommended):** Store connection data on the line/arrow itself: `startBinding?: { objectId, edge, ratio }`, `endBinding?: { objectId, edge, ratio }`. When present, (x,y) and (x2,y2) are derived from the bound objects (or stored and recomputed on load/move). Then CONNECTION interactions are only needed for *semantic* “A is connected to B” (e.g. for the AI). For rendering and move behavior, the arrow object is the source of truth. **Recommendation:** Add optional `startBinding` and `endBinding` to LINE/ARROW objects; keep CONNECTION interactions for AI/diagram semantics, or drop CONNECTION and use only bindings for v1.

**Referential integrity:** `interactions[].object1Id` and `object2Id` reference `objects[].id` inside the same `content`. Postgres cannot enforce that inside JSONB. Keep IDs in sync in application code (and in the agent); consider a Zod refinement or a server-side validation step that checks every interaction’s object1Id/object2Id exists in objects.

**Summary:** The model is sufficient for a basic Excalidraw. For v1, no schema change is required. Add bindings on arrows and the small optional fields above when you implement connectors and richer text/arrows.

### 1.3 API Layer (tRPC, not Express)

The notes mention "NodeJs + Express" and REST-style routes; this project uses **tRPC**. All canvas data (including objects and interactions) lives in the Canvas table’s `content` JSONB column; there are no separate object or interaction routers.

#### Canvas router

- **create:** `canvas.create` — input: `{ name?, width?, height? }`. Sets `userId` from `ctx.session`. Initializes `content` to `{ objects: [], interactions: [] }`. Returns full canvas (including `content`).
- **update:** `canvas.update` — input: `{ id, name?, width?, height? }`. Updates only top-level metadata. Ensures `userId` match. Returns updated canvas.
- **updateContent:** `canvas.updateContent` — input: `{ id, content }`. Replaces the entire `content` JSONB (validated with Zod). Use for any change to objects or interactions: read canvas, mutate `content` in app code, call `updateContent`. Ensures `userId` match. Returns updated canvas.
- **delete:** `canvas.delete` — input: `{ id }`. Ensures `userId` match. Returns success.
- **list:** `canvas.list` — input: optional `{ limit?, cursor? }`. Returns canvases for current user only (can omit `content` in list to keep payloads small, or include it; recommend **omit** for list).
- **getById:** `canvas.getById` — input: `{ id }`. Returns one canvas including full `content` (objects + interactions). 404 if not found or not owned.

All mutations verify that the canvas belongs to the current user.

### 1.4 Agent API

Notes: `POST /api/v1/agent` with "conversation, canvas | canvas selection, state".

**Clarifications:**

- **Conversation** — Array of messages (role + content). Stored per canvas or per user; recommend **per canvas** so each canvas has its own thread. Table: `Message` with `canvasId`, `role` ('user' | 'assistant' | 'system'), `content` text, `createdAt`. Optionally `id` and ordering (e.g. by `createdAt` or `sequenceId`).
- **Canvas | canvas selection** — Send either (1) full canvas snapshot (canvas + objects + interactions) or (2) selected object IDs + full canvas. Recommendation: **full snapshot** for simplicity so the model always has full context; selection can be sent as an extra field (e.g. `selectedObjectIds: string[]`) so the agent can prioritize "make the square bigger" by finding the selected square.
- **State** — Unclear. Interpret as: (1) **UI state** (e.g. selected ids, current tool) so the agent knows what is selected; and/or (2) **session/typing state**. We'll define state as: `{ selectedObjectIds: string[], currentTool?: string }` only. No need to persist state on the server beyond what’s in the request.

**Procedure design:**

- **Agent send message:** `agent.sendMessage` — input: `{ canvasId, message: string, selectedObjectIds?: string[] }`.
  - Load canvas by id (one row; `content` has all objects and interactions); build conversation history (last N messages); call OpenAI (or another provider) with system prompt that describes the canvas schema and allowed actions (e.g. "you can suggest object updates: position, size, color").
  - **Response strategy:** Notes say "SSE triggers when openai responds" and "based on event type: frontend queries for conversation update or canvas update or both". So we need **streaming** and **structured events**.
- **Concrete flow:**
  1. **Streaming:** Use tRPC subscription or HTTP SSE. Recommendation: **tRPC subscription** (e.g. `agent.streamResponse`) that yields events: `{ type: 'thinking' }` | `{ type: 'message', content: string }` | `{ type: 'canvas_delta', ... }` | `{ type: 'done' }`. If tRPC subscriptions are not set up, fallback: **single long-lived procedure** that uses a generator/async iterable to stream SSE-like chunks; or a separate **HTTP route** `POST /api/agent/stream` that does SSE (and reads auth from cookie/header).
  2. **Persistence:** After stream completes, persist (a) the new user message, (b) the assistant message (full content), (c) any canvas `content` changes the agent produced (via `canvas.updateContent`). Source of truth remains the DB; frontend can apply deltas optimistically or refetch canvas + messages when it receives `done`.
  3. **Tool use:** The LLM should use structured tools (e.g. "update_object", "create_object", "delete_object") so that we parse the response, apply edits to the in-memory `content`, then call `canvas.updateContent` and send `canvas_delta` events (or "canvas updated, refetch by id").

**Minimal first version:** Skip streaming; single procedure `agent.sendMessage` that (1) appends user message, (2) calls OpenAI with conversation + canvas (including `content`), (3) parses tool calls or structured output, (4) applies edits to the canvas `content` and persists via `canvas.updateContent`, (5) appends assistant message, (6) returns `{ assistantMessage, canvas }`. Frontend shows "thinking" for the duration of the request and on success refetches canvas (with full `content`) and re-renders. Add streaming in a second phase.

### 1.5 Backend Implementation Order

1. **Schema:** Add Drizzle table `Canvas` with `content` JSONB; add `Message` (and `User` if not using NextAuth’s). No separate Object or Interaction tables. Run migrations.
2. **Canvas CRUD:** Implement `canvas` tRPC router (create, update, updateContent, delete, list, getById). Validate `content` with Zod on create/updateContent and getById.
3. **Agent:** Implement `agent.sendMessage`: load canvas (with `content`), load recent messages, call LLM with schema description and tool definitions, apply tool calls to `content` and persist via `canvas.updateContent`, save messages, return result. Add streaming later if time permits.
4. **Auth:** Add session (NextAuth or minimal) and enforce `userId` on all canvas-scoped procedures.

---

## Part 2: Frontend

### 2.1 Global State & Providers (Clarified)

Notes suggest a provider tree. Clarifications and specifics:

- **GlobalStateProvider (user, canvasId):** Provides current user (from session) and current **canvas id** (from URL, e.g. `/canvas/[id]`). So the app has one "current canvas" at a time; list view has no canvas id.
- **Undo/RedoStateProvider:** Tracks history of canvas `content` (objects + interactions) as a stack. Scope: per canvas. Store serializable snapshots of the full `content` object (same shape as DB). Max depth (e.g. 50). Undo/redo only in Edit mode; when agent is running, undo can be disabled (see locking below).
- **ToolStateProvider:** Current tool: `GRAB` | `POINTER`. Sub-mode for POINTER: `SQUARE` | `CIRCLE` | `LINE` | `ARROW` | `TEXT`. So: GRAB = pan/drag canvas; POINTER = select or draw. Drawing uses the sub-mode to create the correct object type.
- **SelectionStateProvider:** Selected object ids: `string[]`. Single or multi-select (e.g. Shift+click). Used for highlighting, property panel, delete, and for agent context (`selectedObjectIds`).
- **ChatStateProvider:** Holds conversation for current canvas (messages array), loading state (e.g. "thinking" dots), and method to send message (calls `agent.sendMessage` and then refetches canvas + messages).

**Order in tree (outer to inner):**  
`GlobalStateProvider` → `UndoRedoStateProvider` → `ToolStateProvider` → `SelectionStateProvider` → (Canvas + Sidebar as siblings under a layout that has access to all). `ChatStateProvider` can wrap the Sidebar or the whole content area so the input can trigger agent and the canvas can react to locking.

### 2.2 Canvas & Objects

- **Canvas:** A div (or SVG) with `width`/`height` from canvas model; supports pan (with GRAB) and zoom. Render all objects from `canvas.content.objects` in `zOrder` order. Coordinate system: origin top-left; (x, y) in same units as canvas (e.g. pixels or logical units). Zoom multiplies the scale; pan adds offset. Objects are positioned in canvas space and transformed by pan/zoom for display.
- **Object:** One component per type: Square, Circle, Line, Arrow, TextBox. Each reads from `canvas.content.objects` and receives pan/zoom so it can render in screen space. Clicks select (and pass selection to SelectionStateProvider); in POINTER + draw sub-mode, drag creates a new object of the current type. Changes are persisted by updating `content` and calling `canvas.updateContent`.

**Rendering:** Either SVG (one `<g>` per object) or HTML/CSS (absolute positioned divs). SVG is natural for lines/arrows and consistent scaling; recommend **SVG** for the canvas layer, with foreignObject for text if needed.

### 2.3 UI Components (Specific)

- **Toolbar:** Buttons for GRAB, POINTER; when POINTER, sub-buttons or dropdown for SQUARE, CIRCLE, LINE, ARROW, TEXT. Active tool highlighted.
- **PropertiesPanel:** Visible when selection length > 0. Shows type and editable fields for the first selected object (or common fields): e.g. x, y, width, height, fill color, stroke color. Changes update the object in `content`, then call `canvas.updateContent` (and refetch or update local state).
- **ZoomControl:** Buttons or slider for zoom in/out; optional "fit to view". Zoom state lives in a small context or in the same provider that holds pan/zoom.
- **UndoRedoControl:** Undo / Redo buttons; disabled when history empty or when canvas is locked by agent.
- **Sidebar:** Contains **Conversation** (list of Message components) and **Input** (textarea + send button; optional keyboard shortcut). When loading, show "thinking" indicator (e.g. animated dots) in the conversation area.

### 2.4 "Make the Square Bigger" User Journey (Step-by-Step)

1. User has a square selected (or types "make the square bigger" and the agent infers from context).
2. User types "make the square bigger" and hits Send.
3. Frontend calls `agent.sendMessage({ canvasId, message, selectedObjectIds })` and sets **agent loading state** (e.g. `isAgentThinking: true`).
4. **Lock the frontend:** Disable object creation/editing, undo/redo, and optionally tool switching (or only disable canvas edits). Show a subtle overlay or message: "Agent is working..."
5. When the backend finishes: it returns (or streams and then sends) the updated canvas/objects. Frontend then:
   - Refetches canvas by id (e.g. `canvas.getById({ id })`) to get authoritative state.
   - Appends the assistant message to the conversation (or refetches messages).
   - Re-renders the canvas with the new objects.
   - Sets `isAgentThinking: false` and **unlocks** the canvas.
6. If we add **SSE/streaming:** On each event, if type is `message`, append to conversation; if type is `canvas_delta` or `done`, refetch canvas and re-render; when `done`, unlock.

**Optimistic updates:** Optional: on `canvas_delta` events, apply in-memory updates so the user sees changes before the final refetch. For v1, "refetch on done" is enough.

### 2.5 Frontend Implementation Order

1. **Routing:** Canvas list page (e.g. `/` or `/canvases`); canvas editor page `/canvas/[id]` that loads canvas by id.
2. **Providers:** Implement GlobalStateProvider (user + canvasId from route), then ToolStateProvider, SelectionStateProvider, UndoRedoStateProvider, ChatStateProvider. Wire them so canvas and sidebar read/write from them.
3. **Canvas + Objects:** Implement canvas component with pan/zoom; render objects from server state by type (Square, Circle, Line, Arrow, Text); wire selection (click to select, update SelectionStateProvider).
4. **Toolbar + drawing:** In POINTER + shape mode, drag on canvas creates new object; add to `content.objects`, call `canvas.updateContent`, then refetch or update local state.
5. **PropertiesPanel:** Edit selected object; mutate object in `content.objects`, call `canvas.updateContent` on change.
6. **Zoom + Undo/Redo:** ZoomControl and UndoRedoControl; undo/redo operate on UndoRedoStateProvider (snapshots of `content`) and sync to server via `canvas.updateContent` when undoing/redoing.
7. **Sidebar + Chat:** Conversation list (from messages for current canvas); Input that calls `agent.sendMessage`; show thinking state and lock canvas during request; on success, refetch canvas + messages and unlock.
8. **Polish:** Keyboard shortcuts (e.g. Enter to send, Escape to clear selection), and ensure "edit/select/move" mode behavior is clear (move = drag selected objects; edit = same as move for position; property edits in panel).

### 2.6 Mode: Select / Edit / Move

Notes say "Mode: Select/Edit/Move". Clarification:

- **Select:** POINTER tool; click to select object(s). No dragging to create.
- **Edit:** Could mean (1) property editing in the panel, or (2) in-place resize (e.g. drag handles). For v1, **Edit = property panel edits**; in-place resize can be a later enhancement.
- **Move:** Dragging a selected object updates its (x, y). So: POINTER + click object = select; POINTER + drag selected = move. POINTER + drag on empty space with a shape tool = create new shape.

So we have two main tools (GRAB, POINTER) and under POINTER we have select/move vs draw (by sub-mode). No separate "Edit" mode required if Edit = property panel; we can label the toolbar as "Select" (POINTER, no shape selected) vs "Draw" (POINTER, shape type selected) vs "Pan" (GRAB).

---

## Summary: What We Clarified

| Topic | Original note | Clarification |
|------|----------------|----------------|
| Storage | Separate tables for canvas, objects, interactions | **Single Canvas table** with **Postgres JSONB `content`** holding `{ objects, interactions }`; one row = full document. |
| Auth | "session with authorization token" | Use NextAuth (or minimal session); every canvas has `userId`; all API checks ownership. |
| Object anchor | "single point they're built around" | Top-left for rects, center for circles; one (x,y) per object; type-specific fields in same object (or nested `properties`). |
| Z-order | "0 -> INF" | Integer; new objects get max+1; bounded int. |
| Interaction locations | "object1Location, object2Location" | Inside `content`: `{ edge, ratio }` for attachment point on each object. |
| API style | Express REST | Use tRPC: canvas.* (create, update, updateContent, delete, list, getById) and agent.sendMessage; no separate object/interaction routers. |
| Agent state | "state" | Request body: selectedObjectIds + full canvas (with `content`); no long-lived server state. |
| Agent response | "SSE triggers" | Prefer tRPC subscription or streaming procedure; v1 can be single request/response then refetch. |
| Lock frontend | "Lock the frontend from changes" | Set `isAgentThinking`; disable content mutate, undo/redo, and optionally tool change; show message. |
| Edit/Select/Move | "Mode: Select/Edit/Move" | GRAB = pan; POINTER = select + move (drag) or draw (drag with shape tool). Edit = property panel. |

---

## File / Module Map (Suggested)

- **DB:** `src/server/db/schema.ts` — add `canvas` (with `content` JSONB) and `message` (and `user` if needed). No object or interaction tables.
- **Shared content schema:** `src/types/canvas.ts` (or `src/server/db/canvas-content.ts`) — Zod schema and TypeScript type for `content` shape (objects + interactions) so frontend and backend share the same semantics.
- **tRPC:** `src/server/api/routers/canvas.ts`, `agent.ts`; register in `root.ts`.
- **Agent logic:** `src/server/agent/` — e.g. `prompt.ts` (system prompt + schema description), `tools.ts` (definitions + execution on `content`), `index.ts` (orchestrate LLM call, then `canvas.updateContent`).
- **Frontend:** `src/app/canvas/[id]/page.tsx` (editor), `src/app/page.tsx` (list); `src/components/canvas/`, `src/components/sidebar/`, `src/components/toolbar/`, `src/components/properties/`; `src/providers/` for all state providers.

This plan is ready to implement backend-first (schema with `content` JSONB → canvas CRUD including updateContent → agent), then frontend (providers → canvas + objects from content → toolbar + properties → chat + lock/unlock).
