"use client";

import { useEffect, useRef, useState } from "react";
import { db } from "@/lib/supabase";
import { useCatalog } from "@/lib/useCatalog";
import { eur } from "@/lib/format";
import { inputCls } from "./ui";
import type { Item } from "@/lib/types";

type Hit = Pick<Item, "id" | "name" | "ref" | "daily_rate" | "serialized">;

/** champ de recherche d'article du catalogue, flèches + Entrée au clavier */
export function ItemSearch({ onPick, placeholder = "Ajouter un article…", exclude = [] }: { onPick: (item: Hit) => void; placeholder?: string; exclude?: string[] }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [idx, setIdx] = useState(0);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const catalog = useCatalog();
  const rankRef = useRef<Map<string | null, number> | null>(null);
  useEffect(() => {
    rankRef.current = catalog?.rank ?? null;
  }, [catalog]);

  useEffect(() => {
    if (q.trim().length < 2) return;
    const t = setTimeout(async () => {
      // chaque mot tapé doit apparaître dans le nom (ex: "zeiss 35" → tous les Zeiss contenant 35)
      const words = q.trim().split(/\s+/).filter(Boolean);
      let query = db().from("items").select("id, name, ref, daily_rate, serialized, category_id").eq("archived", false);
      for (const w of words) query = query.ilike("name", `%${w.replace(/[%_]/g, "")}%`);
      const { data } = await query.order("name").limit(300);
      const r = rankRef.current;
      setHits(
        ((data ?? []) as (Hit & { category_id: string | null })[])
          .filter((h) => !exclude.includes(h.id))
          .sort((a, b) => (r?.get(a.category_id) ?? 999) - (r?.get(b.category_id) ?? 999) || a.name.localeCompare(b.name)),
      );
      setIdx(0);
      setOpen(true);
    }, 200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  useEffect(() => {
    const h = (e: MouseEvent) => boxRef.current && !boxRef.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const shown = q.trim().length < 2 ? [] : hits;
  const pick = (h: Hit) => {
    onPick(h);
    setQ("");
    setHits([]);
    setOpen(false);
  };

  return (
    <div ref={boxRef} className="relative">
      <input
        className={inputCls}
        value={q}
        placeholder={placeholder}
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => shown.length > 0 && setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setIdx((i) => Math.min(i + 1, shown.length - 1));
          else if (e.key === "ArrowUp") setIdx((i) => Math.max(i - 1, 0));
          else if (e.key === "Enter" && shown[idx]) pick(shown[idx]);
          else if (e.key === "Escape") setOpen(false);
        }}
      />
      {open && shown.length > 0 && (
        <ul className="absolute left-0 right-0 top-full z-30 mt-1 max-h-96 overflow-y-auto rounded-lg border-2 border-black bg-white shadow-comic">
          <li className="sticky top-0 border-b border-black/20 bg-white px-3 py-1 text-[10px] font-bold uppercase tracking-wide text-black/50">
            {shown.length >= 300 ? "300+ résultats, préciser la recherche" : `${shown.length} résultat${shown.length > 1 ? "s" : ""}`}
          </li>
          {shown.map((h, i) => (
            <li
              key={h.id}
              onMouseDown={() => pick(h)}
              onMouseEnter={() => setIdx(i)}
              className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-sm ${i === idx ? "bg-black text-white" : ""}`}
            >
              <span>
                {h.name} {h.ref && <span className="opacity-50">· {h.ref}</span>}
              </span>
              <span className="text-xs opacity-60">{eur(h.daily_rate)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
