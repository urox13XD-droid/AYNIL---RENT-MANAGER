"use client";

import { useEffect, useRef, useState } from "react";
import type { CatalogItem } from "./useCatalog";

// lien entre l'encart inventaire (barre latérale) et la liste du job ouvert
let selected: CatalogItem | null = null;
const selListeners = new Set<(i: CatalogItem | null) => void>();
const addListeners = new Set<(i: CatalogItem) => void>();

export const jobPicker = {
  select(i: CatalogItem | null) {
    selected = i;
    selListeners.forEach((l) => l(i));
  },
  add(i: CatalogItem) {
    addListeners.forEach((l) => l(i));
  },
};

export function usePickedItem(): CatalogItem | null {
  const [v, setV] = useState<CatalogItem | null>(selected);
  useEffect(() => {
    selListeners.add(setV);
    return () => void selListeners.delete(setV);
  }, []);
  return v;
}

export function useOnPickAdd(cb: (i: CatalogItem) => void) {
  const ref = useRef(cb);
  useEffect(() => {
    ref.current = cb;
  });
  useEffect(() => {
    const l = (i: CatalogItem) => ref.current(i);
    addListeners.add(l);
    return () => void addListeners.delete(l);
  }, []);
}
