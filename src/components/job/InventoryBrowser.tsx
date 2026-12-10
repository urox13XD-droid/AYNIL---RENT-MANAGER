"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { categoryPath } from "@/lib/format";
import { matchWords, useCatalog, type CatalogItem } from "@/lib/useCatalog";
import { jobPicker, usePickedItem } from "@/lib/jobPicker";

/** encart inventaire complet à gauche de la liste : recherche par mots clés, catégories par ordre d'importance */
export function InventoryBrowser({ inJob = true }: { inJob?: boolean }) {
  const router = useRouter();
  const picked = usePickedItem();
  const [qty, setQty] = useState(1);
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
      <div className="flex items-center gap-1.5">
        {inJob && (
        <input
          className="h-8 w-11 shrink-0 rounded-lg border-2 border-black bg-white px-1 text-center text-sm outline-none"
          type="number"
          min={1}
          value={qty}
          onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
        />
        )}
        <input
          className="h-8 min-w-0 flex-1 rounded-lg border-2 border-black bg-white px-2 text-sm outline-none"
          placeholder="Search…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <div className="mt-1 text-[10px] font-bold uppercase tracking-wide text-black/50">{catalog ? `${total} items` : "…"}</div>
      <div className="mt-1 min-h-0 flex-1 overflow-y-auto">
        {groups.map((g) => {
          const isOpen = searching || open.has(g.id);
          return (
            <div key={g.id}>
              <button
                className="flex w-full items-center gap-1.5 border-b border-black/10 py-1 text-left font-display text-[13px] uppercase tracking-wide hover:bg-black/[0.04]"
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
                    onClick={() => (inJob ? jobPicker.select(i) : router.push(`/inventory/${i.id}`))}
                    onDoubleClick={() => inJob && jobPicker.add(i, qty)}
                    title={i.name}
                    className={`flex w-full items-center justify-between gap-2 px-2 py-0.5 pl-5 text-left text-xs ${
                      picked?.id === i.id ? "bg-black text-white" : "hover:bg-black/10"
                    }`}
                  >
                    <span className="truncate">{i.name}</span>
                    
                  </button>
                ))}
            </div>
          );
        })}
      </div>
      {inJob && (
      <button
        disabled={!picked}
        onClick={() => picked && jobPicker.add(picked, qty)}
        className="mt-2 shrink-0 rounded-lg border-[2.5px] border-black bg-black py-1 text-xs font-bold uppercase tracking-wide text-white shadow-comic-sm hover:bg-white hover:text-black disabled:opacity-30"
      >
        ADD{picked ? ` ${qty}` : ""}
      </button>
      )}
    </div>
  );
}
