"use client";

import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";

type SelectionContextValue = {
  selectedObjectId: string | null;
  setSelectedObjectId: (id: string | null) => void;
};

const SelectionContext = createContext<SelectionContextValue | null>(null);

export function SelectionProvider({ children }: { children: ReactNode }) {
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const value: SelectionContextValue = {
    selectedObjectId,
    setSelectedObjectId: useCallback((id: string | null) => setSelectedObjectId(id), []),
  };
  return (
    <SelectionContext.Provider value={value}>
      {children}
    </SelectionContext.Provider>
  );
}

export function useSelection() {
  const ctx = useContext(SelectionContext);
  if (!ctx) throw new Error("useSelection must be used within SelectionProvider");
  return ctx;
}
