"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CanvasObject, LineTerminator } from "~/types/canvas";

import { useCanvas } from "./canvas-context";
import { useSelection } from "./selection-context";
import { getSvgPoint } from "./svg-utils";

const HIGHLIGHT_STROKE = "#0066ff";
const HIGHLIGHT_STROKE_WIDTH = 2;
const HANDLE_R = 5;
const HANDLE_FILL = "#fff";
const HANDLE_STROKE = "#0066ff";
const TERMINATOR_SIZE = 8;

type ResizeHandle =
  | "nw"
  | "ne"
  | "sw"
  | "se"
  | "e"
  | "start"
  | "end";

type DragState =
  | { type: "move"; objectId: string; offsetX: number; offsetY: number }
  | {
      type: "resize";
      objectId: string;
      handle: ResizeHandle;
      startMouseX: number;
      startMouseY: number;
      startObject: CanvasObject;
    };

function LineTerminatorShape({
  x,
  y,
  angleDeg,
  type,
  stroke,
  strokeWidth,
}: {
  x: number;
  y: number;
  angleDeg: number;
  type: LineTerminator;
  stroke: string;
  strokeWidth: number;
}) {
  if (type === "none") return null;

  if (type === "bullet") {
    const r = Math.max(3, strokeWidth * 1.5);
    return (
      <circle
        cx={x}
        cy={y}
        r={r}
        fill={stroke}
        stroke={stroke}
        strokeWidth={strokeWidth * 0.5}
      />
    );
  }

  if (type === "square") {
    const s = TERMINATOR_SIZE;
    return (
      <g transform={`translate(${x}, ${y}) rotate(${angleDeg})`}>
        <rect
          x={-s / 2}
          y={-s / 2}
          width={s}
          height={s}
          fill={stroke}
          stroke={stroke}
          strokeWidth={strokeWidth * 0.5}
        />
      </g>
    );
  }

  // arrow or reverseArrow: triangle with tip at origin
  const tipAngle = type === "reverseArrow" ? angleDeg + 180 : angleDeg;
  const size = TERMINATOR_SIZE;
  const path = `M 0 0 L ${-size} ${-size / 2} L ${-size} ${size / 2} Z`;
  return (
    <g transform={`translate(${x}, ${y}) rotate(${tipAngle})`}>
      <path d={path} fill={stroke} stroke={stroke} strokeWidth={strokeWidth * 0.5} />
    </g>
  );
}

function renderLineWithTerminators(
  object: CanvasObject,
  stroke: string,
  strokeWidth: number,
  onClick: (e: React.MouseEvent) => void,
) {
  const x1 = object.x;
  const y1 = object.y;
  const x2 = object.x2 ?? object.x;
  const y2 = object.y2 ?? object.y;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const angleEndDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const angleStartDeg = (Math.atan2(-dy, -dx) * 180) / Math.PI;

  const startT = (object.startTerminator ?? "none") as LineTerminator;
  const endT = (object.endTerminator ?? (object.type === "ARROW" ? "arrow" : "none")) as LineTerminator;

  return (
    <g>
      <line
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={stroke}
        strokeWidth={strokeWidth}
        cursor="pointer"
        onClick={onClick}
      />
      <LineTerminatorShape
        x={x1}
        y={y1}
        angleDeg={angleStartDeg}
        type={startT}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
      <LineTerminatorShape
        x={x2}
        y={y2}
        angleDeg={angleEndDeg}
        type={endT}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
    </g>
  );
}

function ResizeHandles({
  object,
  svgRef,
  onResizeStart,
}: {
  object: CanvasObject;
  svgRef: React.RefObject<SVGSVGElement | null>;
  onResizeStart: (handle: ResizeHandle, evt: React.MouseEvent) => void;
}) {
  const handleProps = (handle: ResizeHandle) => ({
    cx: 0,
    cy: 0,
    r: HANDLE_R,
    fill: HANDLE_FILL,
    stroke: HANDLE_STROKE,
    strokeWidth: 2,
    cursor: "pointer",
    onMouseDown: (e: React.MouseEvent) => {
      e.stopPropagation();
      onResizeStart(handle, e);
    },
  });

  if (object.type === "SQUARE") {
    const w = object.width ?? 100;
    const h = object.height ?? 80;
    const x = object.x;
    const y = object.y;
    const corners: { handle: ResizeHandle; x: number; y: number }[] = [
      { handle: "nw", x, y },
      { handle: "ne", x: x + w, y },
      { handle: "sw", x, y: y + h },
      { handle: "se", x: x + w, y: y + h },
    ];
    return (
      <g pointerEvents="all">
        {corners.map(({ handle, x: hx, y: hy }) => (
          <circle
            key={handle}
            {...handleProps(handle)}
            cx={hx}
            cy={hy}
          />
        ))}
      </g>
    );
  }

  if (object.type === "CIRCLE") {
    const w = object.width ?? 100;
    const h = object.height ?? 100;
    const r = Math.min(w, h) / 2;
    return (
      <g pointerEvents="all">
        <circle
          {...handleProps("e")}
          cx={object.x + r}
          cy={object.y}
        />
      </g>
    );
  }

  if (object.type === "LINE" || object.type === "ARROW") {
    const x2 = object.x2 ?? object.x;
    const y2 = object.y2 ?? object.y;
    return (
      <g pointerEvents="all">
        <circle {...handleProps("start")} cx={object.x} cy={object.y} />
        <circle {...handleProps("end")} cx={x2} cy={y2} />
      </g>
    );
  }

  return null;
}

function CanvasObjectShape({
  object,
  isSelected,
  onSelect,
  onMoveStart,
  onTextEditBlur,
  textEditValue,
  onTextEditChange,
  onTextDragBarMouseDown,
}: {
  object: CanvasObject;
  isSelected: boolean;
  onSelect: () => void;
  onMoveStart?: (e: React.MouseEvent) => void;
  textEditValue?: string;
  onTextEditChange?: (text: string) => void;
  onTextEditBlur?: () => void;
  onTextDragBarMouseDown?: (e: React.MouseEvent) => void;
}) {
  const fill = object.fillColor ?? "#e0e0e0";
  const stroke = object.strokeColor ?? "#333";
  const strokeWidth = object.strokeWidth ?? 1;

  const moveProps =
    isSelected && onMoveStart
      ? { onMouseDown: (e: React.MouseEvent) => { e.stopPropagation(); onMoveStart(e); } }
      : {};

  const commonProps = {
    fill,
    stroke,
    strokeWidth,
    cursor: isSelected ? "move" : "pointer",
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation();
      onSelect();
    },
    ...moveProps,
  };

  const renderHighlight = () => {
    if (!isSelected) return null;
    switch (object.type) {
      case "SQUARE": {
        const w = object.width ?? 100;
        const h = object.height ?? 80;
        return (
          <rect
            x={object.x - HIGHLIGHT_STROKE_WIDTH}
            y={object.y - HIGHLIGHT_STROKE_WIDTH}
            width={w + HIGHLIGHT_STROKE_WIDTH * 2}
            height={h + HIGHLIGHT_STROKE_WIDTH * 2}
            fill="none"
            stroke={HIGHLIGHT_STROKE}
            strokeWidth={HIGHLIGHT_STROKE_WIDTH}
            strokeDasharray="4 2"
            pointerEvents="none"
          />
        );
      }
      case "CIRCLE": {
        const w = object.width ?? 100;
        const h = object.height ?? 100;
        const r = Math.min(w, h) / 2 + HIGHLIGHT_STROKE_WIDTH;
        return (
          <circle
            cx={object.x}
            cy={object.y}
            r={r}
            fill="none"
            stroke={HIGHLIGHT_STROKE}
            strokeWidth={HIGHLIGHT_STROKE_WIDTH}
            strokeDasharray="4 2"
            pointerEvents="none"
          />
        );
      }
      case "LINE":
      case "ARROW": {
        const x2 = object.x2 ?? object.x;
        const y2 = object.y2 ?? object.y;
        return (
          <line
            x1={object.x}
            y1={object.y}
            x2={x2}
            y2={y2}
            stroke={HIGHLIGHT_STROKE}
            strokeWidth={(object.strokeWidth ?? 1) + HIGHLIGHT_STROKE_WIDTH * 2}
            strokeDasharray="4 2"
            pointerEvents="none"
          />
        );
      }
      case "TEXT": {
        const tw = object.width ?? 200;
        const th = object.height ?? 80;
        return (
          <rect
            x={object.x - HIGHLIGHT_STROKE_WIDTH}
            y={object.y - 16 - HIGHLIGHT_STROKE_WIDTH}
            width={tw + HIGHLIGHT_STROKE_WIDTH * 2}
            height={th + HIGHLIGHT_STROKE_WIDTH * 2}
            fill="none"
            stroke={HIGHLIGHT_STROKE}
            strokeWidth={HIGHLIGHT_STROKE_WIDTH}
            strokeDasharray="4 2"
            pointerEvents="none"
          />
        );
      }
      default:
        return null;
    }
  };

  switch (object.type) {
    case "SQUARE":
      return (
        <g>
          <rect
            x={object.x}
            y={object.y}
            width={object.width ?? 100}
            height={object.height ?? 80}
            {...commonProps}
          />
          {renderHighlight()}
        </g>
      );
    case "CIRCLE": {
      const w = object.width ?? 100;
      const h = object.height ?? 100;
      const r = Math.min(w, h) / 2;
      return (
        <g>
          <circle
            cx={object.x}
            cy={object.y}
            r={r}
            {...commonProps}
          />
          {renderHighlight()}
        </g>
      );
    }
    case "LINE":
    case "ARROW":
      return (
        <g>
          {renderLineWithTerminators(object, stroke, strokeWidth, commonProps.onClick)}
          {renderHighlight()}
        </g>
      );
    case "TEXT": {
      const textW = object.width ?? 200;
      const textH = object.height ?? 80;
      const showTextarea = isSelected && onTextEditChange;
      const displayValue = textEditValue !== undefined ? textEditValue : (object.text ?? "");
      return (
        <g>
          {showTextarea ? (
            <foreignObject
              x={object.x}
              y={object.y - 16}
              width={textW}
              height={textH}
              className="overflow-visible"
            >
              <div className="flex flex-col" style={{ width: textW, height: textH }}>
                <div
                  role="button"
                  tabIndex={0}
                  className="cursor-move border-b-2 border-[#0066ff] bg-blue-50 px-2 py-1 text-xs text-gray-600"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onTextDragBarMouseDown?.(e);
                  }}
                >
                  Drag to move
                </div>
                <textarea
                  value={displayValue}
                  onChange={(e) => onTextEditChange?.(e.target.value)}
                  onBlur={onTextEditBlur}
                  className="min-h-0 flex-1 resize overflow-auto rounded-b border-2 border-t-0 border-[#0066ff] bg-white p-2 text-sm outline-none"
                  style={{
                    fontFamily: "sans-serif",
                    fontSize: 16,
                    boxSizing: "border-box",
                  }}
                  onClick={(e) => e.stopPropagation()}
                />
              </div>
            </foreignObject>
          ) : (
            <text
              x={object.x}
              y={object.y}
              fill={stroke}
              fontSize={16}
              fontFamily="sans-serif"
              cursor="pointer"
              onClick={commonProps.onClick}
            >
              {object.text ?? ""}
            </text>
          )}
          {renderHighlight()}
        </g>
      );
    }
    default:
      return null;
  }
}

function computeResizedObject(
  start: CanvasObject,
  handle: ResizeHandle,
  currentMouseX: number,
  currentMouseY: number,
  startMouseX: number,
  startMouseY: number,
): CanvasObject {
  if (start.type === "SQUARE") {
    const w = start.width ?? 100;
    const h = start.height ?? 80;
    const dx = currentMouseX - startMouseX;
    const dy = currentMouseY - startMouseY;
    let x = start.x;
    let y = start.y;
    let nw = w;
    let nh = h;
    if (handle === "se") {
      nw = Math.max(20, w + dx);
      nh = Math.max(20, h + dy);
    } else if (handle === "sw") {
      x = start.x + dx;
      nw = Math.max(20, w - dx);
      nh = Math.max(20, h + dy);
      y = start.y;
    } else if (handle === "ne") {
      y = start.y + dy;
      nw = Math.max(20, w + dx);
      nh = Math.max(20, h - dy);
      x = start.x;
    } else if (handle === "nw") {
      x = start.x + dx;
      y = start.y + dy;
      nw = Math.max(20, w - dx);
      nh = Math.max(20, h - dy);
    }
    return { ...start, x, y, width: nw, height: nh };
  }
  if (start.type === "CIRCLE") {
    const w = start.width ?? 100;
    const h = start.height ?? 100;
    const r0 = Math.min(w, h) / 2;
    const cx = start.x;
    const cy = start.y;
    const startHandleX = cx + r0;
    const startHandleY = cy;
    const dx = currentMouseX - startMouseX;
    const newR = Math.max(10, r0 + dx);
    const size = newR * 2;
    return { ...start, width: size, height: size };
  }
  if (start.type === "LINE" || start.type === "ARROW") {
    const x2 = start.x2 ?? start.x;
    const y2 = start.y2 ?? start.y;
    const dx = currentMouseX - startMouseX;
    const dy = currentMouseY - startMouseY;
    if (handle === "start") {
      return {
        ...start,
        x: start.x + dx,
        y: start.y + dy,
      };
    }
    return {
      ...start,
      x2: x2 + dx,
      y2: y2 + dy,
    };
  }
  return start;
}

export function CanvasView() {
  const { canvas, updateContent } = useCanvas();
  const { selectedObjectId, setSelectedObjectId } = useSelection();
  const svgRef = useRef<SVGSVGElement>(null);
  const [draftObject, setDraftObject] = useState<CanvasObject | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [editingTextValue, setEditingTextValue] = useState<string | null>(null);

  const getEffectiveObject = useCallback(
    (obj: CanvasObject) =>
      draftObject && draftObject.id === obj.id ? draftObject : obj,
    [draftObject],
  );

  useEffect(() => {
    if (!dragState || !svgRef.current) return;
    const svg = svgRef.current;

    const handleMouseMove = (evt: MouseEvent) => {
      const pt = getSvgPoint(svg, evt);
      if (dragState.type === "move") {
        setDraftObject((prev) => {
          if (!prev || prev.id !== dragState.objectId) return prev;
          const dx = pt.x - (prev.x + dragState.offsetX);
          const dy = pt.y - (prev.y + dragState.offsetY);
          if (prev.type === "LINE" || prev.type === "ARROW") {
            const x2 = prev.x2 ?? prev.x;
            const y2 = prev.y2 ?? prev.y;
            return {
              ...prev,
              x: prev.x + dx,
              y: prev.y + dy,
              x2: x2 + dx,
              y2: y2 + dy,
            };
          }
          return { ...prev, x: prev.x + dx, y: prev.y + dy };
        });
        return;
      }
      if (dragState.type === "resize") {
        const next = computeResizedObject(
          dragState.startObject,
          dragState.handle,
          pt.x,
          pt.y,
          dragState.startMouseX,
          dragState.startMouseY,
        );
        setDraftObject(next);
      }
    };

    const handleMouseUp = () => {
      if (!canvas || !dragState) return;
      setDraftObject((prev) => {
        if (!prev || prev.id !== dragState.objectId) return prev;
        const newObjects = canvas.content.objects.map((o) =>
          o.id === prev.id ? prev : o,
        );
        updateContent({ ...canvas.content, objects: newObjects });
        return null;
      });
      setDragState(null);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [dragState, canvas, updateContent]);

  const handleMoveStart = useCallback(
    (objectId: string, evt: React.MouseEvent) => {
      if (!svgRef.current || !canvas) return;
      const obj = canvas.content.objects.find((o) => o.id === objectId);
      if (!obj) return;
      const pt = getSvgPoint(svgRef.current, evt.nativeEvent);
      const offsetX = pt.x - obj.x;
      const offsetY = pt.y - obj.y;
      setDraftObject(obj);
      setDragState({ type: "move", objectId, offsetX, offsetY });
    },
    [canvas],
  );

  const handleResizeStart = useCallback(
    (objectId: string, handle: ResizeHandle, evt: React.MouseEvent) => {
      if (!svgRef.current || !canvas) return;
      const obj = canvas.content.objects.find((o) => o.id === objectId);
      if (!obj) return;
      const pt = getSvgPoint(svgRef.current, evt.nativeEvent);
      setDraftObject(obj);
      setDragState({
        type: "resize",
        objectId,
        handle,
        startMouseX: pt.x,
        startMouseY: pt.y,
        startObject: obj,
      });
    },
    [canvas],
  );

  const handleTextEditBlur = useCallback(
    (objectId: string) => {
      if (editingTextValue === null || !canvas) return;
      const newObjects = canvas.content.objects.map((o) =>
        o.id === objectId ? { ...o, text: editingTextValue } : o,
      );
      updateContent({ ...canvas.content, objects: newObjects });
      setEditingTextValue(null);
    },
    [editingTextValue, canvas, updateContent],
  );

  if (!canvas) return null;

  const sortedObjects = [...canvas.content.objects].sort(
    (a, b) => a.zOrder - b.zOrder,
  );

  return (
    <svg
      ref={svgRef}
      width={canvas.width}
      height={canvas.height}
      viewBox={`0 0 ${canvas.width} ${canvas.height}`}
      className="block border border-gray-300 bg-white"
      style={{ maxWidth: "100%", height: "auto" }}
      onClick={() => {
        setSelectedObjectId(null);
        setEditingTextValue(null);
      }}
    >
      {sortedObjects.map((obj) => {
        const effective = getEffectiveObject(obj);
        const isSelected = selectedObjectId === obj.id;
        const isTextSelected = isSelected && effective.type === "TEXT";
        return (
          <g key={obj.id}>
            <CanvasObjectShape
              object={effective}
              isSelected={isSelected}
              onSelect={() => {
                setSelectedObjectId(obj.id);
                if (obj.type === "TEXT") setEditingTextValue(obj.text ?? "");
              }}
              onMoveStart={
                isSelected && effective.type !== "TEXT"
                  ? (e) => handleMoveStart(obj.id, e)
                  : undefined
              }
              textEditValue={isTextSelected ? (editingTextValue ?? effective.text ?? "") : undefined}
              onTextEditChange={isTextSelected ? setEditingTextValue : undefined}
              onTextEditBlur={
                isTextSelected
                  ? () => handleTextEditBlur(obj.id)
                  : undefined
              }
              onTextDragBarMouseDown={
                isTextSelected ? (e) => handleMoveStart(obj.id, e) : undefined
              }
            />
            {isSelected && (
              <ResizeHandles
                object={effective}
                svgRef={svgRef}
                onResizeStart={(handle, e) => handleResizeStart(obj.id, handle, e)}
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}
