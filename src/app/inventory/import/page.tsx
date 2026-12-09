"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Card, ErrorBox, PageTitle } from "@/components/ui";
import { db, humanError } from "@/lib/supabase";
import { eur } from "@/lib/format";
import { useSites } from "@/lib/useSites";

type Row = { sub: string; name: string; price: number; qty: number };

/** CSV « Sous-catégorie;Nom;Prix location / jour;Inventaire » (séparateur ; ou ,) */
function parseCsv(text: string): Row[] {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  const sep = (lines[0].match(/;/g)?.length ?? 0) >= (lines[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const split = (l: string) => {
    const out: string[] = [];
    let cur = "";
    let q = false;
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (ch === '"') {
        if (q && l[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = !q;
      } else if (ch === sep && !q) {
        out.push(cur);
        cur = "";
      } else cur += ch;
    }
    out.push(cur);
    return out.map((s) => s.trim());
  };
  const num = (s: string) => Number((s || "0").replace(/[€\s ]/g, "").replace(",", ".")) || 0;
  const header = split(lines[0]).map((h) => h.toLowerCase());
  const hasHeader = header.some((h) => h.includes("nom") || h.includes("name"));
  return (hasHeader ? lines.slice(1) : lines)
    .map(split)
    .filter((c) => c[1])
    .map((c) => ({ sub: (c[0] || "SANS CATÉGORIE").toUpperCase(), name: c[1], price: num(c[2]), qty: Math.max(0, Math.round(num(c[3]))) }));
}

const BATCH = 500;

export default function ImportPage() {
  const { siteId } = useSites();
  const [rows, setRows] = useState<Row[]>([]);
  const [fileName, setFileName] = useState("");
  const [progress, setProgress] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load(file: File) {
    setError(null);
    setDone(null);
    setFileName(file.name);
    try {
      setRows(parseCsv(await file.text()));
    } catch {
      setError("Fichier illisible.");
    }
  }

  async function run() {
    if (!siteId) return setError("Aucune agence.");
    setBusy(true);
    setError(null);
    try {
      // 1. catégories manquantes
      setProgress("Catégories…");
      const { data: cats0 } = await db().from("categories").select("id, name, parent_id");
      const cats = new Map((cats0 ?? []).filter((c) => !c.parent_id).map((c) => [c.name as string, c.id as string]));
      const missing = Array.from(new Set(rows.map((r) => r.sub))).filter((s) => !cats.has(s));
      if (missing.length) {
        const { data, error } = await db()
          .from("categories")
          .insert(missing.map((name) => ({ name, parent_id: null })))
          .select("id, name");
        if (error) throw error;
        for (const c of data ?? []) cats.set(c.name, c.id);
      }

      // 2. articles déjà présents (même nom + même catégorie) → mis à jour, pas dupliqués
      setProgress("Lecture de l'inventaire existant…");
      const existing = new Map<string, string>();
      for (let from = 0; ; from += 1000) {
        const { data, error } = await db().from("items").select("id, name, category_id").range(from, from + 999);
        if (error) throw error;
        for (const it of data ?? []) existing.set(`${it.category_id}|${it.name}`, it.id);
        if (!data || data.length < 1000) break;
      }

      // 3. création / mise à jour des articles
      const ids = new Map<Row, string>();
      const toInsert = rows.filter((r) => !existing.has(`${cats.get(r.sub)}|${r.name}`));
      const toUpdate = rows.filter((r) => existing.has(`${cats.get(r.sub)}|${r.name}`));
      for (const r of toUpdate) ids.set(r, existing.get(`${cats.get(r.sub)}|${r.name}`)!);
      for (let i = 0; i < toInsert.length; i += BATCH) {
        setProgress(`Création des articles ${i + 1}–${Math.min(i + BATCH, toInsert.length)} / ${toInsert.length}…`);
        const part = toInsert.slice(i, i + BATCH);
        const { data, error } = await db()
          .from("items")
          .insert(part.map((r) => ({ name: r.name, category_id: cats.get(r.sub), daily_rate: r.price, serialized: false })))
          .select("id");
        if (error) throw error;
        (data ?? []).forEach((d, k) => ids.set(part[k], d.id));
      }
      for (let i = 0; i < toUpdate.length; i += BATCH) {
        setProgress(`Mise à jour des prix ${i + 1}–${Math.min(i + BATCH, toUpdate.length)} / ${toUpdate.length}…`);
        const part = toUpdate.slice(i, i + BATCH);
        const { error } = await db()
          .from("items")
          .upsert(part.map((r) => ({ id: ids.get(r), name: r.name, category_id: cats.get(r.sub), daily_rate: r.price })));
        if (error) throw error;
      }

      // 4. quantités en stock (articles gérés en quantité, sans emplacement)
      const stock = rows.filter((r) => ids.has(r)).map((r) => ({ item_id: ids.get(r), site_id: siteId, location_id: null, quantity: r.qty }));
      for (let i = 0; i < stock.length; i += BATCH) {
        setProgress(`Quantités ${i + 1}–${Math.min(i + BATCH, stock.length)} / ${stock.length}…`);
        const { error } = await db().from("stock_levels").upsert(stock.slice(i, i + BATCH), { onConflict: "item_id,site_id,location_id" });
        if (error) throw error;
      }
      setDone(`${toInsert.length} articles créés, ${toUpdate.length} mis à jour, ${missing.length} catégories créées.`);
      setRows([]);
    } catch (e) {
      setError(humanError(e as { message?: string; code?: string }));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  const bySub = rows.reduce<Record<string, number>>((a, r) => ((a[r.sub] = (a[r.sub] ?? 0) + 1), a), {});

  return (
    <div>
      <div className="mb-2 text-xs font-bold uppercase tracking-wide text-black/50">
        <Link href="/inventory" className="hover:underline">
          Inventaire
        </Link>{" "}
        / Import
      </div>
      <PageTitle sub="Fichier CSV : Sous-catégorie ; Nom ; Prix location / jour ; Inventaire. Un article déjà présent (même nom, même catégorie) est mis à jour, pas dupliqué.">
        Importer des articles
      </PageTitle>

      <Card>
        <label
          className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-[2.5px] border-dashed border-black px-6 py-10 text-center hover:bg-black/[0.03]"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files[0];
            if (f) load(f);
          }}
        >
          <span className="font-display text-xl uppercase">{fileName || "Glisser le fichier CSV ici"}</span>
          <span className="text-xs text-black/50">ou cliquer pour choisir</span>
          <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => e.target.files?.[0] && load(e.target.files[0])} />
        </label>

        <div className="mt-4 flex flex-col gap-3">
          <ErrorBox error={error} />
          {done && <div className="rounded-lg border-2 border-black bg-[#baf3db] px-3 py-2 text-sm font-semibold">{done}</div>}
          {rows.length > 0 && (
            <>
              <div className="text-sm">
                <b>{rows.length}</b> articles, <b>{Object.keys(bySub).length}</b> sous-catégories,{" "}
                <b>{rows.reduce((s, r) => s + r.qty, 0)}</b> unités au total.
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {Object.entries(bySub)
                  .sort()
                  .map(([s, n]) => (
                    <span key={s} className="rounded border border-black/30 px-1.5 py-0.5">
                      {s} · {n}
                    </span>
                  ))}
              </div>
              <table className="grid-table">
                <thead>
                  <tr>
                    <th>Sous-catégorie</th>
                    <th>Nom</th>
                    <th className="text-right">Prix / jour</th>
                    <th className="text-right">Inventaire</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 15).map((r, i) => (
                    <tr key={i}>
                      <td>{r.sub}</td>
                      <td>{r.name}</td>
                      <td className="text-right">{eur(r.price)}</td>
                      <td className="text-right">{r.qty}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length > 15 && <div className="text-xs text-black/50">… et {rows.length - 15} autres</div>}
              <Button variant="solid" onClick={run} disabled={busy}>
                {busy ? progress ?? "Import…" : `Importer ${rows.length} articles`}
              </Button>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
