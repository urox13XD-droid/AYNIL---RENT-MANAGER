"use client";

import { useEffect, useState } from "react";
import { db } from "./supabase";
import { sortedCategories } from "./format";
import type { Category } from "./types";

export type CatalogItem = { id: string; name: string; category_id: string | null; daily_rate: number; serialized: boolean };
type Catalog = { cats: Category[]; items: CatalogItem[]; rank: Map<string | null, number> };

// cache partagé entre les pages : chargé une fois, rechargé quand le catalogue change
let cache: Catalog | null = null;
let pending: Promise<Catalog> | null = null;
const listeners = new Set<(c: Catalog) => void>();
let subscribed = false;

async function fetchCatalog(): Promise<Catalog> {
  const { data: c } = await db().from("categories").select("*");
  const items: CatalogItem[] = [];
  for (let from = 0; ; from += 1000) {
    const { data } = await db()
      .from("items")
      .select("id, name, category_id, daily_rate, serialized")
      .eq("archived", false)
      .order("name")
      .range(from, from + 999);
    items.push(...((data ?? []) as CatalogItem[]));
    if (!data || data.length < 1000) break;
  }
  const cats = sortedCategories((c ?? []) as Category[]);
  const rank = new Map<string | null, number>(cats.map((x, i) => [x.id, i]));
  return { cats, items, rank };
}

function refresh() {
  pending = fetchCatalog().then((c) => {
    cache = c;
    pending = null;
    listeners.forEach((l) => l(c));
    return c;
  });
  return pending;
}

function subscribe() {
  if (subscribed) return;
  subscribed = true;
  let t: ReturnType<typeof setTimeout> | null = null;
  const later = () => {
    if (t) clearTimeout(t);
    t = setTimeout(refresh, 1000);
  };
  db()
    .channel("catalog")
    .on("postgres_changes", { event: "*", schema: "public", table: "items" }, later)
    .on("postgres_changes", { event: "*", schema: "public", table: "categories" }, later)
    .subscribe();
}

/** catalogue complet (catégories dans l'ordre d'importance + articles actifs) */
export function useCatalog(): Catalog | null {
  const [cat, setCat] = useState<Catalog | null>(cache);
  useEffect(() => {
    listeners.add(setCat);
    subscribe();
    if (!cache && !pending) refresh();
    else if (pending) pending.then(setCat);
    return () => {
      listeners.delete(setCat);
    };
  }, []);
  return cat;
}

/** filtre : chaque mot tapé doit être dans le nom */
export function matchWords(name: string, q: string): boolean {
  const n = name.toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => n.includes(w));
}

// rang des catégories seul (léger, pour trier listes, devis et documents)
let rankCache: Map<string | null, number> | null = null;
export function useCategoryRank(): Map<string | null, number> | undefined {
  const [rank, setRank] = useState<Map<string | null, number> | null>(rankCache);
  useEffect(() => {
    if (rankCache) return;
    db()
      .from("categories")
      .select("*")
      .then(({ data }) => {
        rankCache = new Map(sortedCategories((data ?? []) as Category[]).map((c, i) => [c.id, i]));
        setRank(rankCache);
      });
  }, []);
  return rank ?? undefined;
}
