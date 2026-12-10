"use client";

import { useRef, useState } from "react";
import { db, humanError } from "./supabase";
import type { JobLine } from "./types";

/** une ligne copiée (Ctrl+C) : collable dans n'importe quel job, même dans un autre onglet */
export type ClipRow = {
  item_id: string | null;
  custom_name: string | null;
  quantity: number;
  unit_price: number | null;
  discount_pct: number;
  comment: string | null;
};
const CLIP_KEY = "aynil-rent-clipboard";

export function copyLines(selected: JobLine[]): number {
  const ids = new Set(selected.map((l) => l.id));
  // un associé dont le parent est aussi copié revient avec son parent
  const rows: ClipRow[] = selected
    .filter((l) => !l.parent_line_id || !ids.has(l.parent_line_id))
    .map((l) => ({
      item_id: l.item_id,
      custom_name: l.custom_name,
      quantity: l.quantity,
      unit_price: l.unit_price,
      discount_pct: Number(l.discount_pct) || 0,
      comment: l.comment,
    }));
  localStorage.setItem(CLIP_KEY, JSON.stringify(rows));
  return rows.length;
}
export function readClipboard(): ClipRow[] {
  try {
    return JSON.parse(localStorage.getItem(CLIP_KEY) ?? "[]") as ClipRow[];
  } catch {
    return [];
  }
}

type Res = { error: { message?: string; code?: string } | null };
type Snapshot = { lines: unknown[]; res: unknown[]; groups: unknown[]; swaps: unknown[] };

/**
 * Toutes les modifications de la liste d'un job.
 * Avant chaque modification, une photo de la liste est gardée : Ctrl+Z la remet en place (20 niveaux).
 */
export function useJobActions(jobId: string, load: () => Promise<void>, setError: (e: string | null) => void) {
  const stack = useRef<Snapshot[]>([]);
  const [undoCount, setUndoCount] = useState(0);

  async function snapshot() {
    const [l, r, g, s] = await Promise.all([
      db().from("job_lines").select("*").eq("job_id", jobId),
      db().from("reservations").select("*").eq("job_id", jobId),
      db().from("job_groups").select("*").eq("job_id", jobId),
      db().from("line_swaps").select("*").eq("job_id", jobId),
    ]);
    stack.current.push({ lines: l.data ?? [], res: r.data ?? [], groups: g.data ?? [], swaps: s.data ?? [] });
    if (stack.current.length > 20) stack.current.shift();
    setUndoCount(stack.current.length);
  }

  async function step<T>(fn: () => Promise<T>): Promise<T> {
    setError(null);
    await snapshot();
    try {
      return await fn();
    } finally {
      await load();
    }
  }
  const check = (r: Res) => {
    if (r.error) setError(humanError(r.error));
    return !r.error;
  };

  async function rawAdd(itemId: string, qty: number, groupId: string | null, withAcc: boolean, withLinks: boolean) {
    const { data, error } = await db().rpc("add_item_to_job", {
      p_job: jobId,
      p_item: itemId,
      p_qty: qty,
      p_with_accessories: withAcc,
      p_with_links: withLinks,
      p_group_id: groupId,
    });
    check({ error });
    return (data as string) ?? null;
  }

  return {
    canUndo: undoCount > 0,

    add: (itemId: string, qty: number, groupId: string | null) => step(() => rawAdd(itemId, qty, groupId, true, true)),

    addMany: (rows: { item_id: string; quantity: number }[], groupId: string | null) =>
      step(async () => {
        for (const r of rows) await rawAdd(r.item_id, r.quantity, groupId, true, true);
      }),

    addGroup: () =>
      step(async () => {
        const { data: last } = await db().from("job_groups").select("sort_order").eq("job_id", jobId).order("sort_order", { ascending: false }).limit(1);
        const { data, error } = await db()
          .from("job_groups")
          .insert({ job_id: jobId, name: "Nouveau groupe", sort_order: (last?.[0]?.sort_order ?? 0) + 10 })
          .select("id")
          .single();
        check({ error });
        return (data?.id as string) ?? null;
      }),

    updateGroup: (groupId: string, patch: { name?: string; discount_pct?: number }) =>
      step(async () => check(await db().from("job_groups").update(patch).eq("id", groupId))),

    // supprime le groupe et toutes ses lignes
    removeGroup: (groupId: string) =>
      step(async () => {
        if (check(await db().from("job_lines").delete().eq("group_id", groupId))) check(await db().from("job_groups").delete().eq("id", groupId));
      }),

    // ligne libre, placée sous la ligne "after" (et ses associés) si elle est donnée
    addCustom: (groupId: string | null, after: JobLine | null) =>
      step(async () => {
        const { data, error } = await db()
          .from("job_lines")
          .insert({
            job_id: jobId,
            custom_name: "Nouvelle ligne",
            quantity: 1,
            group_id: after ? (after.group_id ?? null) : groupId,
            anchor_line_id: after?.id ?? null,
            sort_order: 9999,
          })
          .select("id")
          .single();
        check({ error });
        return (data?.id as string) ?? null;
      }),

    update: (lineId: string, patch: Partial<JobLine>) => step(async () => check(await db().from("job_lines").update(patch).eq("id", lineId))),

    remove: (lineIds: string[]) => step(async () => check(await db().from("job_lines").delete().in("id", lineIds))),

    reserve: (lineId: string | null, itemId: string, deviceId: string, groupId: string | null) =>
      step(async () => {
        const lid = lineId ?? (await rawAdd(itemId, 1, groupId, true, true));
        if (!lid) return null;
        if (!check(await db().from("reservations").insert({ job_id: jobId, job_line_id: lid, device_id: deviceId }))) return lid;
        // un n° de série de plus que la quantité prévue : la quantité suit
        const [{ count }, { data: line }] = await Promise.all([
          db().from("reservations").select("id", { count: "exact", head: true }).eq("job_line_id", lid).neq("state", "cancelled"),
          db().from("job_lines").select("quantity").eq("id", lid).single(),
        ]);
        if (count && line && count > line.quantity) await db().from("job_lines").update({ quantity: count }).eq("id", lid);
        return lid;
      }),

    // retour partiel / échange : passent aussi par la photo (Ctrl+Z)
    returnLine: (lineId: string, undo: boolean) => step(async () => check(await db().rpc("return_line", { p_line: lineId, p_undo: undo }))),
    swap: (lineId: string, fromDevice: string | null, toItem: string, toDevice: string | null) =>
      step(async () => check(await db().rpc("swap_line", { p_line: lineId, p_from_device: fromDevice, p_to_item: toItem, p_to_device: toDevice }))),
    release: (resId: string) => step(async () => check(await db().from("reservations").delete().eq("id", resId))),

    paste: (rows: ClipRow[], groupId: string | null) =>
      step(async () => {
        for (const r of rows) {
          if (r.item_id) {
            const lid = await rawAdd(r.item_id, r.quantity, groupId, true, false);
            if (lid && (r.unit_price !== null || r.discount_pct || r.comment))
              await db().from("job_lines").update({ unit_price: r.unit_price, discount_pct: r.discount_pct, comment: r.comment }).eq("id", lid);
          } else {
            check(
              await db().from("job_lines").insert({
                job_id: jobId,
                custom_name: r.custom_name ?? "Ligne",
                quantity: r.quantity,
                group_id: groupId,
                unit_price: r.unit_price,
                discount_pct: r.discount_pct,
                comment: r.comment,
                sort_order: 9999,
              }),
            );
          }
        }
      }),

    undo: async () => {
      const snap = stack.current.pop();
      setUndoCount(stack.current.length);
      if (!snap) return;
      setError(null);
      const { error } = await db().rpc("restore_job_lines", { p_job: jobId, p_lines: snap.lines, p_res: snap.res, p_groups: snap.groups, p_swaps: snap.swaps });
      if (error) setError(humanError(error));
      await load();
    },
  };
}

export type JobActions = ReturnType<typeof useJobActions>;
