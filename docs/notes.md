Struction

> **Implementation plan:** See **docs/implementation-plan.md** for a detailed, unambiguous plan (backend → frontend) that clarifies everything below.

Build an AI Native Competitor to Excalidraw
- User can prompt the chat
- e.g. Generate a system diagram for Figma
Example:
- elements on the page -> Tell chat to make this border green instead of red
- Move diagram left/right

Out of Scope:
- Scaling
- Collaboration

Focus on Data Model



Data Model Ideas:
- Canvas (Width, Height)
- Objects (Square, Circle, Arrow, Line Segment, TextBox) (have a single point they're built around)
  - Z layer

UI Only:
- Edit (allow undo redo)
- Zoom
Mode: Select/Edit/Move

OOS: Grouping

Object {
  absolutePosition [number, number] # (x,y)
  z-layer number # 0 -> INF
  type:
  size
}

Interaction {
  object1
  object2
  type: CONNECTION | SURROUNDING
  object1Location:
  object2Location:
}


- NodeJs + Express

POST /api/v1/canvas - Create a canvas
POST /api/v1/canvas/:id - Update a canvas
Delete /api/v1/canvas/:id 

GET /api/v1/canvas - List all canvases for user (query params to filter) (Assumption, session with an authorization token for filtering to user
GET /api/v1/canvas/:id



POST /api/v1/agent
  conversation
  canvas | canvas selection
  state

- React
App
  GlobalStateProvider (user, canvasId)
    Undo/RedoStateProvider
      ToolStateProvider (Grab v. Pointer) (Pointer -> Square|Line)
        SelectionStateProvider
          Canvas
            Object
            Object
            Object
          Toolbar
          PropertiesPanel
          ZoomControl
          UndoRedoControl
          ChatStateProvider
            Sidebar
            Conversation
                 Message[]
                 Thinking dotdotdot
            Input
              TextArea
              Keyboard


Make the Square Bigger User Journey
- User type make the square bigger
- Post conversation, canvas, serialized states to backend
- Frontend displays a thinking state (dotdotdot)
- Lock the frontend from changes <--
- SSE triggers when openai responds
- based on event type: frontend queries for conversation update or canvas update or both
- frontend POSTS to get canvas by id
- frontend re-renders entire canvas (if it's at all different)
- frontend unlocks



