"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { ItemSearch } from "./ItemSearch";
import { Card, Empty, ErrorBox, inputCls } from "./ui";
import { db, humanError } from "@/lib/supabase";
import { useRealtime } from "@/lib/useRealtime";

type Row = { id: string; child_item_id: string; quantity: number; items: { name: string } | null };

/**
 * Liste d'articles liés à un article :
 *   - item_accessories : associés (sous l'article dans une liste)
 *   - item_links kind=auto : ajoutés automatiquement en lignes séparées
 *   - item_links kind=option : proposés à l'ajout (quantité par défaut, 0 = proposé mais non coché)
 */
export function LinkedItemsCard({
  parentId,
  title,
  table,
  kind,
  placeholder,
}: {
  parentId: string;
  title: string;
  table: "item_accessories" | "item_links";
  kind?: "auto" | "option";
  placeholder: string;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  const minQty = kind === "option" ? 0 : 1;

  const load = useCallback(async () => {
    let q = db().from(table).select("id, child_item_id, quantity, items:child_item_id(name)").eq("parent_item_id", parentId);
    if (kind) q = q.eq("kind", kind);
    const { data } = await q.order("sort_order");
    setRows((data ?? []) as unknown as Row[]);
  }, [parentId, table, kind]);
  useRealtime([table], load, `${table}-${kind}-${parentId}`);

  async function run(p: PromiseLike<{ error: { message?: string; code?: string } | null }>) {
    setError(null);
    const { error } = await p;
    if (error) setError(humanError(error));
    load();
  }

  return (
    <Card title={title}>
      <div className="mb-3">
        <ItemSearch
          placeholder={placeholder}
          exclude={[parentId, ...rows.map((r) => r.child_item_id)]}
          onPick={(h) =>
            run(db().from(table).insert({ parent_item_id: parentId, child_item_id: h.id, quantity: 1, sort_order: rows.length, ...(kind ? { kind } : {}) }))
          }
        />
      </div>
      <ErrorBox error={error} />
      {rows.length === 0 ? (
        <Empty>Aucun</Empty>
      ) : (
        <table className="grid-table">
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="w-20">
                  <input
                    type="number"
                    min={minQty}
                    className={`${inputCls} py-0.5`}
                    defaultValue={r.quantity}
                    key={`${r.id}-${r.quantity}`}
                    onBlur={(e) => {
                      const v = Math.max(minQty, Number(e.target.value) || 0);
                      if (v !== r.quantity) run(db().from(table).update({ quantity: v }).eq("id", r.id));
                    }}
                  />
                </td>
                <td>
                  <Link href={`/inventory/${r.child_item_id}`} className="hover:underline">
                    {r.items?.name}
                  </Link>
                </td>
                <td className="w-10 text-right">
                  <button className="font-black hover:opacity-50" onClick={() => run(db().from(table).delete().eq("id", r.id))}>
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
