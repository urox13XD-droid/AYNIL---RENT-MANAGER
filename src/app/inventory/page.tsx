"use client";

import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { Badge, Button, Empty, ErrorBox, Field, inputCls, Modal, PageTitle } from "@/components/ui";
import { db, humanError } from "@/lib/supabase";
import { eur } from "@/lib/format";
import { useRealtime } from "@/lib/useRealtime";
import { useSites } from "@/lib/useSites";
import type { Category, InventoryRow } from "@/lib/types";

export default function InventoryPage() {
  const router = useRouter();
  const { siteId } = useSites();
  const [rows, setRows] = useState<InventoryRow[]>([]);
  const [cats, setCats] = useState<Category[]>([]);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [onlyOut, setOnlyOut] = useState(false);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    if (!siteId) return;
    const [r, c] = await Promise.all([
      db().from("inventory_summary").select("*").eq("site_id", siteId).order("name"),
      db().from("categories").select("*").order("sort_order").order("name"),
    ]);
    setRows((r.data ?? []) as InventoryRow[]);
    setCats((c.data ?? []) as Category[]);
  }, [siteId]);

  useRealtime(["reservations", "devices", "stock_levels"], load);

  const filtered = useMemo(() => {
    const ql = q.toLowerCase();
    return rows.filter(
      (r) =>
        (!ql || r.name.toLowerCase().includes(ql) || (r.ref ?? "").toLowerCase().includes(ql) || (r.brand ?? "").toLowerCase().includes(ql)) &&
        (!cat || r.category_id === cat) &&
        (!onlyOut || r.out_count > 0),
    );
  }, [rows, q, cat, onlyOut]);

  const totals = filtered.reduce(
    (a, r) => ({ total: a.total + r.total, in: a.in + r.in_stock, out: a.out + r.out_count, m: a.m + r.maintenance_count + r.hs_count }),
    { total: 0, in: 0, out: 0, m: 0 },
  );

  return (
    <div>
      <PageTitle
        sub={`${filtered.length} articles · ${totals.total} unités · ${totals.in} au stock · ${totals.out} dehors · ${totals.m} maintenance/HS`}
        actions={<Button variant="solid" onClick={() => setOpen(true)}>+ Nouvel article</Button>}
      >
        Inventaire
      </PageTitle>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input className={`${inputCls} max-w-sm`} placeholder="Rechercher (nom, réf, marque)…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={`${inputCls} max-w-[200px]`} value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">Toutes catégories</option>
          {cats.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-xs font-semibold">
          <input type="checkbox" checked={onlyOut} onChange={(e) => setOnlyOut(e.target.checked)} /> Seulement ce qui est dehors
        </label>
      </div>
      {filtered.length === 0 ? (
        <Empty>Aucun article</Empty>
      ) : (
        <table className="grid-table rounded-xl border-[2.5px] border-black shadow-comic">
          <thead>
            <tr>
              <th>Réf</th>
              <th>Article</th>
              <th>Catégorie</th>
              <th className="text-right">Prix/jour</th>
              <th className="text-right">Total</th>
              <th className="text-right">Au stock</th>
              <th className="text-right">Dehors</th>
              <th className="text-right">Maint.</th>
              <th className="text-right">HS</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => (
              <tr key={r.item_id} className="clickable" onClick={() => router.push(`/inventory/${r.item_id}`)}>
                <td className="text-black/60">{r.ref}</td>
                <td className="font-semibold">
                  {r.name} {!r.serialized && <span className="text-[10px] font-bold text-black/40">QTÉ</span>}
                </td>
                <td>{cats.find((c) => c.id === r.category_id)?.name}</td>
                <td className="text-right">{eur(r.daily_rate)}</td>
                <td className="text-right font-bold">{r.total}</td>
                <td className="text-right">{r.in_stock > 0 ? <Badge color="#baf3db">{r.in_stock}</Badge> : 0}</td>
                <td className="text-right">{r.out_count > 0 ? <Badge color="#fedec8">{r.out_count}</Badge> : 0}</td>
                <td className="text-right">{r.maintenance_count > 0 ? <Badge color="#f8e6a0">{r.maintenance_count}</Badge> : 0}</td>
                <td className="text-right">{r.hs_count > 0 ? <Badge color="#ffd5d2">{r.hs_count}</Badge> : 0}</td>
              </tr>
            ))}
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
    if (!category_id && newCat.trim()) {
      const { data, error } = await db().from("categories").insert({ name: newCat.trim().toUpperCase() }).select("id").single();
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
            {cats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="… ou nouvelle catégorie">
          <input className={inputCls} value={newCat} disabled={!!f.category_id} onChange={(e) => setNewCat(e.target.value)} placeholder="MÉCANIQUE" />
        </Field>
        <Field label="Prix location / jour HT">
          <input className={inputCls} type="number" step="0.01" value={f.daily_rate} onChange={(e) => setF({ ...f, daily_rate: e.target.value })} />
        </Field>
        <Field label="Prix d'achat HT">
          <input className={inputCls} type="number" step="0.01" value={f.purchase_price} onChange={(e) => setF({ ...f, purchase_price: e.target.value })} />
        </Field>
        <label className="col-span-2 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.serialized} onChange={(e) => setF({ ...f, serialized: e.target.checked })} />
          Suivi par numéro de série (décocher pour les consommables / petites pièces gérées en quantité)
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
