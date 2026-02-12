# AI Component Plan

This document describes the AI-backed chat and agent layer: conversation storage, REST/tRPC endpoints, and the agent that applies user requests to the canvas using OpenAI GPT-4.

---

## Overview

- **Conversations** — Messages are stored per canvas. A **conversations** resource (tRPC procedures) lets the frontend list messages for the current canvas to populate the **sidebar chat**.
- **Agent** — Sending a message is synonymous with calling the **agent** endpoint. The frontend sends: current **canvas** (with full content), **conversation** context (or the agent loads it by canvasId), and **serialized frontend state** (e.g. `selectedObjectIds`). The agent uses **OpenAI GPT-4** to compute canvas updates and returns the updated canvas (and new assistant message).

---

## Backend: Conversations Resource

**Purpose:** Populate the sidebar chat with the thread for the current canvas.

| Procedure            | Input                    | Description |
|----------------------|--------------------------|-------------|
| `conversations.list` | `{ canvasId, limit?, cursor? }` | Returns messages for the given canvas, ordered by `createdAt` (oldest first for chat display). Used by the sidebar to render the conversation. |

- **Storage:** Messages are stored in the existing `message` table: `canvasId`, `role` ('user' | 'assistant' | 'system'), `content`, `createdAt`.
- **Creation:** User and assistant messages are created by the **agent** when the user sends a message (see Agent flow). No separate “create message” procedure is required for the chat UI; the agent persists both the user message and the assistant reply.

---

## Backend: Agent Endpoint

**Purpose:** Handle “user sent a message.” Accept canvas + conversation + frontend state, call GPT-4, apply edits to the canvas, persist messages, return updated canvas and assistant message.

### Request (frontend → agent)

The frontend sends:

- **canvasId** — Which canvas (and thus which conversation thread).
- **userId** — For authorization (must match canvas owner).
- **message** — The user’s natural-language message (e.g. “make the square bigger”, “add a red circle”).
- **selectedObjectIds** (optional) — Serialized frontend state: IDs of currently selected objects. The agent can use this to disambiguate (“the square” = selected square).

The agent **loads** from the database:

- Full canvas (including `content`: objects + interactions).
- Recent conversation messages for this canvas (for context).

So the effective “prompt” context is: **conversation history + full canvas content + selected object IDs + user message**.

### Flow

1. **Load** canvas by id (with `content`) and verify `userId` matches.
2. **Load** recent messages for `canvasId` (e.g. last 20) to build conversation history.
3. **Build prompt** for OpenAI GPT-4:
   - **System prompt:** Describes the canvas schema (objects with id, type, x, y, zOrder, type-specific fields; interactions), and instructs the model to return the **full updated `content`** as JSON (objects + interactions) after applying the user’s request. Optionally mention that `selectedObjectIds` refer to the user’s current selection.
   - **User messages:** Conversation history (role + content) plus the new user message.
   - **Structured ask:** “Apply the user’s latest request to the canvas. Return only a single JSON object of the form `{ \"objects\": [...], \"interactions\": [...] }` with the complete updated content.”
4. **Call OpenAI** (GPT-4) with the API key from **`.env`** (`OPENAI_API_KEY`).
5. **Parse** the model response (extract JSON, validate with the shared Zod `canvasContentSchema`).
6. **Persist:**
   - Insert the **user** message into `message`.
   - Insert the **assistant** message (e.g. short summary or “Done.” plus the model’s text if we capture it).
   - Call **canvas.updateContent** with the new `content`.
7. **Return** `{ assistantMessage, canvas }` so the frontend can update the sidebar and re-render the canvas.

### Response

- **assistantMessage** — The persisted assistant message (id, content, createdAt).
- **canvas** — The updated canvas (including `content`) so the frontend can refetch or use this directly.

---

## Environment

- **OPENAI_API_KEY** — Read from `.env` (server-side only). Used by the agent endpoint to call the OpenAI API. Add to `.env.example` as a placeholder; validate in `src/env.js` for the server schema.

---

## Frontend Contract (summary)

- **Sidebar chat:** Call `conversations.list({ canvasId })` to populate the conversation. When the user sends a message, call **agent.sendMessage** with:
  - `canvasId`
  - `userId`
  - `message` (user text)
  - `selectedObjectIds` (optional; from selection state).
- On success: append the returned assistant message to the conversation (or refetch `conversations.list`), replace canvas state with the returned **canvas** (or refetch `canvas.getById`), and unlock the UI.

---

## File / Module Map

- **Conversations:** `src/server/api/routers/conversations.ts` — `list` by canvasId. Register in `src/server/api/root.ts`.
- **Agent:** `src/server/api/routers/agent.ts` — `sendMessage`; optionally `src/server/agent/prompt.ts` and `src/server/agent/call-openai.ts` for system prompt and OpenAI call. Register in `src/server/api/root.ts`.
- **Env:** `OPENAI_API_KEY` in `src/env.js` (server), `.env.example`.

---

## Implementation Order

1. Add `OPENAI_API_KEY` to env schema and `.env.example`; install `openai` package.
2. Implement **conversations** router: `list` by canvasId (order by createdAt asc for chat).
3. Implement **agent** router: load canvas + messages, build prompt, call GPT-4, parse JSON, validate with `canvasContentSchema`, update content and save user + assistant messages, return result.
4. Wire frontend: sidebar uses `conversations.list`; send button uses `agent.sendMessage` with canvasId, message, selectedObjectIds; on success, update conversation and canvas.
