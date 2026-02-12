"use client";

import { useCanvas } from "./canvas-context";
import { useSelection } from "./selection-context";

export function PropertiesPanel() {
  const { canvas, updateContent } = useCanvas();
  const { selectedObjectId } = useSelection();

  if (!canvas) return null;

  const selectedObject = selectedObjectId
    ? canvas.content.objects.find((obj) => obj.id === selectedObjectId)
    : null;

  if (!selectedObject) {
    return (
      <div className="rounded-lg border border-gray-200 bg-white p-4 text-sm text-gray-500">
        Select an object on the canvas to edit its properties.
      </div>
    );
  }

  const handleStrokeColorChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    const newObjects = canvas.content.objects.map((obj) =>
      obj.id === selectedObjectId ? { ...obj, strokeColor: value } : obj,
    );
    updateContent({ ...canvas.content, objects: newObjects });
  };

  const handleStrokeWidthChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.valueAsNumber;
    if (Number.isNaN(value) || value < 0) return;
    const newObjects = canvas.content.objects.map((obj) =>
      obj.id === selectedObjectId ? { ...obj, strokeWidth: value } : obj,
    );
    updateContent({ ...canvas.content, objects: newObjects });
  };

  const strokeColor = selectedObject.strokeColor ?? "#333333";
  const strokeWidth = selectedObject.strokeWidth ?? 1;

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <h3 className="mb-3 text-sm font-semibold text-gray-700">
        Properties — {selectedObject.type}
      </h3>
      <div className="space-y-3">
        <div>
          <label
            htmlFor="stroke-color"
            className="mb-1 block text-xs font-medium text-gray-500"
          >
            Border color
          </label>
          <div className="flex items-center gap-2">
            <input
              id="stroke-color"
              type="color"
              value={strokeColor}
              onChange={handleStrokeColorChange}
              className="h-9 w-14 cursor-pointer rounded border border-gray-300"
            />
            <input
              type="text"
              value={strokeColor}
              onChange={(e) => {
                const next = canvas.content.objects.map((obj) =>
                  obj.id === selectedObjectId
                    ? { ...obj, strokeColor: e.target.value }
                    : obj,
                );
                updateContent({ ...canvas.content, objects: next });
              }}
              className="flex-1 rounded border border-gray-300 px-2 py-1.5 text-sm"
            />
          </div>
        </div>
        <div>
          <label
            htmlFor="stroke-width"
            className="mb-1 block text-xs font-medium text-gray-500"
          >
            Stroke width
          </label>
          <input
            id="stroke-width"
            type="number"
            min={0}
            step={0.5}
            value={strokeWidth}
            onChange={handleStrokeWidthChange}
            className="w-full rounded border border-gray-300 px-2 py-1.5 text-sm"
          />
        </div>
      </div>
    </div>
  );
}
