"use client";

import { useMemo, useState } from "react";
import { eur, categoryPath } from "@/lib/format";
import { matchWords, useCatalog, type CatalogItem } from "@/lib/useCatalog";
import { inputCls } from "@/components/ui";

/** encart inventaire complet à gauche de la liste : recherche par mots clés, catégories par ordre d'importance */
export function InventoryBrowser({ onAdd }: { onAdd: (item: CatalogItem) => void }) {
  const catalog = useCatalog();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const searching = q.trim().length > 0;

  const groups = useMemo(() => {
    if (!catalog) return [];
    const items = searching ? catalog.items.filter((i) => matchWords(i.name, q)) : catalog.items;
    const by = new Map<string, CatalogItem[]>();
    for (const i of items) {
      const k = i.category_id ?? "none";
      if (!by.has(k)) by.set(k, []);
      by.get(k)!.push(i);
    }
    const out = catalog.cats.filter((c) => by.has(c.id)).map((c) => ({ id: c.id, label: categoryPath(catalog.cats, c.id), items: by.get(c.id)! }));
    if (by.has("none")) out.push({ id: "none", label: "Sans catégorie", items: by.get("none")! });
    return out;
  }, [catalog, q, searching]);

  const total = groups.reduce((s, g) => s + g.items.length, 0);

  return (
    <div className="flex h-full flex-col">
      <input className={inputCls} placeholder="Rechercher…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="mt-1 text-[10px] font-bold uppercase tracking-wide text-black/50">{catalog ? `${total} articles` : "Chargement…"}</div>
      <div className="mt-1 min-h-0 flex-1 overflow-y-auto">
        {groups.map((g) => {
          const isOpen = searching || open.has(g.id);
          return (
            <div key={g.id}>
              <button
                className="flex w-full items-center gap-1.5 border-b border-black/10 py-1 text-left font-display text-sm uppercase tracking-wide hover:bg-black/[0.04]"
                onClick={() =>
                  setOpen((s) => {
                    const n = new Set(s);
                    if (n.has(g.id)) n.delete(g.id);
                    else n.add(g.id);
                    return n;
                  })
                }
              >
                <span className="w-3 text-[10px]">{isOpen ? "▼" : "▶"}</span>
                {g.label}
                <span className="font-sans text-[10px] font-bold text-black/40">{g.items.length}</span>
              </button>
              {isOpen &&
                g.items.map((i) => (
                  <button
                    key={i.id}
                    onClick={() => onAdd(i)}
                    title="Ajouter à la liste"
                    className="flex w-full items-center justify-between gap-2 px-2 py-0.5 pl-5 text-left text-xs hover:bg-black hover:text-white"
                  >
                    <span className="truncate">{i.name}</span>
                    <span className="shrink-0 opacity-50">{eur(i.daily_rate)}</span>
                  </button>
                ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
