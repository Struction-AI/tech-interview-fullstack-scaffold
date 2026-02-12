import { DEFAULT_USER_ID } from "~/constants";
import { api, HydrateClient } from "~/trpc/server";

import { CanvasEditor } from "./_components/canvas/canvas-editor";

export default async function Home() {
  const list = await api.canvas.list({ userId: DEFAULT_USER_ID, limit: 10 });
  const firstCanvasId = list.items[0]?.id;
  const canvas = firstCanvasId
    ? await api.canvas.getById({ id: firstCanvasId, userId: DEFAULT_USER_ID })
    : null;

  return (
    <HydrateClient>
      <main className="min-h-screen bg-gray-100 p-6">
        <div className="mx-auto max-w-6xl">
          <h1 className="mb-4 text-2xl font-semibold text-gray-800">
            Struction
          </h1>
          {canvas ? (
            <div className="rounded-lg bg-white p-4 shadow-sm">
              {canvas.name && (
                <p className="mb-2 text-sm text-gray-500">{canvas.name}</p>
              )}
              <CanvasEditor initialCanvas={canvas} />
            </div>
          ) : (
            <p className="rounded-lg bg-white p-6 text-gray-500 shadow-sm">
              No canvases yet. Run{" "}
              <code className="rounded bg-gray-200 px-1">pnpm db:seed</code> to
              create one.
            </p>
          )}
        </div>
      </main>
    </HydrateClient>
  );
}
