"use client";

import type { CanvasWithContent } from "./canvas-context";
import { CanvasProvider } from "./canvas-context";
import { SelectionProvider } from "./selection-context";
import { CanvasView } from "./canvas-view";
import { PropertiesPanel } from "./properties-panel";

export function CanvasEditor({
  initialCanvas,
}: {
  initialCanvas: CanvasWithContent | null;
}) {
  return (
    <CanvasProvider initialCanvas={initialCanvas}>
      <SelectionProvider>
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <div className="min-w-0 flex-1">
            <CanvasView />
          </div>
          <div className="w-full shrink-0 lg:w-64">
            <PropertiesPanel />
          </div>
        </div>
      </SelectionProvider>
    </CanvasProvider>
  );
}
