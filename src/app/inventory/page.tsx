"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, Empty, ErrorBox, Field, inputCls, Modal, PageTitle } from "@/components/ui";
import { db, humanError } from "@/lib/supabase";
import { useAuth } from "@/components/AuthProvider";
import { categoryPath, eur, sortedCategories } from "@/lib/format";
import { useRealtime } from "@/lib/useRealtime";
import { useSites } from "@/lib/useSites";
import type { Category, InventoryRow } from "@/lib/types";

// état de la page gardé pendant la session : on retrouve l'inventaire tel qu'on l'a laissé
const VIEW_KEY = "aynil-rent-inventory-view";
type View = { q: string; cat: string; expanded: string[]; scroll: number };
const readView = (): View => {
  if (typeof window === "undefined") return { q: "", cat: "", expanded: [], scroll: 0 };
  try {
    return { q: "", cat: "", expanded: [], scroll: 0, ...JSON.parse(sessionStorage.getItem(VIEW_KEY) ?? "{}") };
  } catch {
    return { q: "", cat: "", expanded: [], scroll: 0 };
  }
};
let cache: { rows: InventoryRow[]; cats: Category[] } | null = null;

export default function InventoryPage() {
  const router = useRouter();
  const { siteId } = useSites();
  const [view0] = useState(readView);
  const [rows, setRows] = useState<InventoryRow[]>(cache?.rows ?? []);
  const [cats, setCats] = useState<Category[]>(cache?.cats ?? []);
  const [q, setQ] = useState(view0.q);
  const [cat, setCat] = useState(view0.cat);
  const [open, setOpen] = useState(false);
  // sections pliées à l'arrivée ; ouvertes = celles cliquées (ou toutes pendant une recherche)
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(view0.expanded));
  const restored = useRef(false);

  // sauvegarde : recherche, filtre, sections ouvertes, position
  useEffect(() => {
    const save = () =>
      sessionStorage.setItem(VIEW_KEY, JSON.stringify({ q, cat, expanded: Array.from(expanded), scroll: restored.current ? window.scrollY : view0.scroll }));
    save();
    window.addEventListener("scroll", save, { passive: true });
    return () => window.removeEventListener("scroll", save);
  }, [q, cat, expanded, view0.scroll]);

  // retour sur la page : on revient à la même position une fois la liste affichée
  useEffect(() => {
    if (restored.current || !rows.length) return;
    restored.current = true;
    requestAnimationFrame(() => window.scrollTo(0, view0.scroll));
  }, [rows.length, view0.scroll]);
  const [error, setError] = useState<string | null>(null);
  const isAdmin = useAuth().profile?.role === "admin";

  async function remove(r: InventoryRow) {
    if (!confirm(`Supprimer « ${r.name} » ?`)) return;
    setError(null);
    const { error } = await db().from("items").delete().eq("id", r.item_id);
    if (error) {
      if (error.code === "23503") {
        if (confirm(`« ${r.name} » est utilisé dans un job, suppression impossible. L'archiver ?`)) {
          await db().from("items").update({ archived: true }).eq("id", r.item_id);
        }
      } else setError(humanError(error));
    }
    load();
  }

  const load = useCallback(async () => {
    if (!siteId) return;
    // la base renvoie 1000 lignes max par requête : on lit par paquets
    const all: InventoryRow[] = [];
    for (let from = 0; ; from += 1000) {
      const { data } = await db().from("inventory_summary").select("*").eq("site_id", siteId).order("name").range(from, from + 999);
      all.push(...((data ?? []) as InventoryRow[]));
      if (!data || data.length < 1000) break;
    }
    const c = await db().from("categories").select("*");
    setRows(all);
    cache = { rows: all, cats: (c.data ?? []) as Category[] };
    setCats((c.data ?? []) as Category[]);
  }, [siteId]);

  useRealtime(["reservations", "devices", "stock_levels", "items", "categories"], load);

  const ordered = useMemo(() => sortedCategories(cats), [cats]);

  // groupes = sous-catégories (ou catégorie seule), dans l'ordre catégorie › sous-catégorie
  const groups = useMemo(() => {
    const ql = q.toLowerCase();
    const inCat = (r: InventoryRow) => {
      if (!cat) return true;
      if (r.category_id === cat) return true;
      return cats.find((c) => c.id === r.category_id)?.parent_id === cat;
    };
    const words = ql.split(/\s+/).filter(Boolean);
    const filtered = rows.filter((r) => {
      const hay = `${r.name} ${r.ref ?? ""} ${r.brand ?? ""}`.toLowerCase();
      return words.every((w) => hay.includes(w)) && inCat(r);
    });
    const list: { id: string; label: string; isTop: boolean; rows: InventoryRow[] }[] = [];
    for (const c of ordered) {
      const rs = filtered.filter((r) => r.category_id === c.id);
      if (rs.length) list.push({ id: c.id, label: categoryPath(cats, c.id), isTop: !c.parent_id, rows: rs });
    }
    const none = filtered.filter((r) => !r.category_id || !cats.some((c) => c.id === r.category_id));
    if (none.length) list.push({ id: "none", label: "Sans catégorie", isTop: true, rows: none });
    return list;
  }, [rows, cats, ordered, q, cat]);

  const all = groups.flatMap((g) => g.rows);
  const searching = q.trim() !== "";
  const isOpen = (id: string) => searching || expanded.has(id);
  const toggle = (id: string) =>
    setExpanded((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div>
      <PageTitle
        sub={`${all.length} articles · ${all.reduce((s, r) => s + r.total, 0)} unités · ${all.reduce((s, r) => s + r.in_stock, 0)} dispo maintenant`}
        actions={
          <>
            <Button onClick={() => setExpanded(new Set())}>Tout replier</Button>
            <Button onClick={() => setExpanded(new Set(groups.map((g) => g.id)))}>Tout déplier</Button>
            <Button onClick={() => router.push("/inventory/import")}>Importer CSV</Button>
            <Button variant="solid" onClick={() => setOpen(true)}>
              + Nouvel article
            </Button>
          </>
        }
      >
        Inventaire
      </PageTitle>
      <ErrorBox error={error} />
      <div className="mb-4 mt-2 flex flex-wrap items-center gap-3">
        <input className={`${inputCls} max-w-sm`} placeholder="Rechercher…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={`${inputCls} max-w-[260px]`} value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">Toutes catégories</option>
          {ordered.map((c) => (
            <option key={c.id} value={c.id}>
              {c.parent_id ? `   › ${c.name}` : c.name}
            </option>
          ))}
        </select>
      </div>
      {groups.length === 0 ? (
        <Empty>Aucun article</Empty>
      ) : (
        <table className="grid-table rounded-xl border-[2.5px] border-black shadow-comic">
          <thead>
            <tr>
              <th>Nom</th>
              <th className="w-32 text-right">Prix loc. / jour</th>
              <th className="w-32 text-right">Prix d&apos;achat</th>
              <th className="w-32 text-right">Inventaire total</th>
              <th className="w-32 text-right">Dispo maintenant</th>
              {isAdmin && <th className="w-8" />}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => [
              <tr key={`g-${g.id}`} className="cursor-pointer select-none" onClick={() => toggle(g.id)}>
                <td colSpan={isAdmin ? 6 : 5} className={`bg-black/[0.04] pt-3 font-display uppercase tracking-wide ${g.isTop ? "text-lg" : "text-base"}`}>
                  <span className="mr-2 inline-block w-3 text-xs">{isOpen(g.id) ? "▼" : "▶"}</span>
                  {g.label} <span className="font-sans text-xs font-bold text-black/40">({g.rows.length})</span>
                </td>
              </tr>,
              ...(!isOpen(g.id)
                ? []
                : g.rows.map((r) => (
                    <tr key={r.item_id} className="clickable" onClick={() => router.push(`/inventory/${r.item_id}`)}>
                      <td className="pl-7 font-semibold">{r.name}</td>
                      <td className="text-right">{eur(r.daily_rate)}</td>
                      <td className="text-right">{r.purchase_price !== null ? eur(r.purchase_price) : <span className="text-black/30">—</span>}</td>
                      <td className="text-right font-bold">{r.total}</td>
                      <td className="text-right">
                        <Badge color={r.in_stock > 0 ? "#baf3db" : "#ffd5d2"}>{r.in_stock}</Badge>
                      </td>
                      {isAdmin && (
                        <td className="text-right">
                          <button
                            title="Supprimer"
                            className="px-1 text-lg font-black leading-none text-black/30 hover:text-red-600"
                            onClick={(e) => {
                              e.stopPropagation();
                              remove(r);
                            }}
                          >
                            ×
                          </button>
                        </td>
                      )}
                    </tr>
                  ))),
            ])}
          </tbody>
        </table>
      )}
      <NewItemModal open={open} onClose={() => setOpen(false)} cats={cats} onCreated={(id) => router.push(`/inventory/${id}`)} />
    </div>
  );
}

function NewItemModal({ open, onClose, cats, onCreated }: { open: boolean; onClose: () => void; cats: Category[]; onCreated: (id: string) => void }) {
  const [f, setF] = useState({ name: "", ref: "", brand: "", category_id: "", daily_rate: "", purchase_price: "", serialized: true });
  const [newCat, setNewCat] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setError(null);
    let category_id: string | null = f.category_id || null;
    if (newCat.trim()) {
      // sous-catégorie de la catégorie choisie, ou nouvelle catégorie principale si rien n'est choisi
      const parent = cats.find((c) => c.id === category_id);
      const parent_id = parent ? (parent.parent_id ?? parent.id) : null;
      const { data, error } = await db().from("categories").insert({ name: newCat.trim().toUpperCase(), parent_id }).select("id").single();
      if (error) return setError(humanError(error));
      category_id = data.id;
    }
    const { data, error } = await db()
      .from("items")
      .insert({
        name: f.name.trim(),
        ref: f.ref.trim() || null,
        brand: f.brand.trim() || null,
        category_id,
        daily_rate: Number(f.daily_rate || 0),
        purchase_price: f.purchase_price ? Number(f.purchase_price) : null,
        serialized: f.serialized,
      })
      .select("id")
      .single();
    if (error) return setError(humanError(error));
    onCreated(data.id);
  }

  return (
    <Modal open={open} onClose={onClose} title="Nouvel article">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nom" className="col-span-2">
          <input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="ARRI - LMB-25 (4x5.650) CLIP-ON" autoFocus />
        </Field>
        <Field label="Référence">
          <input className={inputCls} value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} />
        </Field>
        <Field label="Marque">
          <input className={inputCls} value={f.brand} onChange={(e) => setF({ ...f, brand: e.target.value })} />
        </Field>
        <Field label="Catégorie">
          <select className={inputCls} value={f.category_id} onChange={(e) => setF({ ...f, category_id: e.target.value })}>
            <option value="">—</option>
            {sortedCategories(cats).map((c) => (
              <option key={c.id} value={c.id}>
                {categoryPath(cats, c.id)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Nouvelle sous-catégorie">
          <input className={inputCls} value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="MATTE BOX" />
        </Field>
        <Field label="Prix location / jour HT">
          <input className={inputCls} type="number" step="0.01" value={f.daily_rate} onChange={(e) => setF({ ...f, daily_rate: e.target.value })} />
        </Field>
        <Field label="Prix d'achat HT">
          <input className={inputCls} type="number" step="0.01" value={f.purchase_price} onChange={(e) => setF({ ...f, purchase_price: e.target.value })} />
        </Field>
        <label className="col-span-2 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.serialized} onChange={(e) => setF({ ...f, serialized: e.target.checked })} />
          Suivi par numéro de série
        </label>
        <div className="col-span-2 flex flex-col gap-3">
          <ErrorBox error={error} />
          <Button variant="solid" onClick={create} disabled={!f.name.trim()}>
            Créer
          </Button>
        </div>
      </div>
    </Modal>
  );
}
