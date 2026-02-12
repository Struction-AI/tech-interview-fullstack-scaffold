"use client";

import {
  useCallback,
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import { DEFAULT_USER_ID } from "~/constants";
import { api } from "~/trpc/react";
import type { CanvasContent } from "~/types/canvas";

export type CanvasWithContent = {
  id: string;
  userId: string;
  name: string | null;
  width: number;
  height: number;
  content: CanvasContent;
  createdAt: Date;
  updatedAt: Date | null;
};

type CanvasContextValue = {
  canvas: CanvasWithContent | null;
  updateContent: (content: CanvasContent) => void;
};

const CanvasContext = createContext<CanvasContextValue | null>(null);

export function CanvasProvider({
  initialCanvas,
  children,
}: {
  initialCanvas: CanvasWithContent | null;
  children: ReactNode;
}) {
  const [canvas, setCanvas] = useState<CanvasWithContent | null>(initialCanvas);

  useEffect(() => {
    setCanvas(initialCanvas);
  }, [initialCanvas?.id]);

  const utils = api.useUtils();
  const { mutate: mutateUpdateContent } = api.canvas.updateContent.useMutation({
    onSuccess: (updated) => {
      setCanvas(updated as CanvasWithContent);
      void utils.canvas.getById.invalidate();
    },
  });

  const updateContent = useCallback(
    (content: CanvasContent) => {
      if (!canvas) return;
      setCanvas((prev) =>
        prev ? { ...prev, content } : prev,
      );
      mutateUpdateContent({
        id: canvas.id,
        userId: DEFAULT_USER_ID,
        content,
      });
    },
    [canvas, mutateUpdateContent],
  );

  const value: CanvasContextValue = {
    canvas,
    updateContent,
  };

  return (
    <CanvasContext.Provider value={value}>{children}</CanvasContext.Provider>
  );
}

export function useCanvas() {
  const ctx = useContext(CanvasContext);
  if (!ctx) throw new Error("useCanvas must be used within CanvasProvider");
  return ctx;
}
