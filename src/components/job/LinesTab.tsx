"use client";

import { useState } from "react";
import { db } from "@/lib/supabase";
import { OptionsModal, type OptionRow } from "./OptionsModal";
import { ItemSearch } from "@/components/ItemSearch";
import { Badge, Card, Empty, inputCls } from "@/components/ui";
import { groupStarts, orderLines } from "@/lib/pricing";
import type { Job, JobLine, Reservation } from "@/lib/types";
import { SerialPanel, type PanelItem } from "./SerialPanel";
import { usePickedItem, useOnPickAdd } from "@/lib/jobPicker";
import { useCategoryRank } from "@/lib/useCatalog";

export function LinesTab({
  job,
  lines,
  reservations,
  onAdd,
  onUpdateLine,
  onDeleteLine,
  onReserve,
  onRelease,
}: {
  job: Job;
  lines: JobLine[];
  reservations: Reservation[];
  onAdd: (itemId: string, qty: number, group: string | null, withAccessories: boolean) => Promise<string | null>;
  onUpdateLine: (id: string, patch: Partial<JobLine>) => void;
  onDeleteLine: (id: string) => void;
  onReserve: (lineId: string | null, itemId: string, deviceId: string, group: string | null, withAccessories: boolean) => Promise<string | null>;
  onRelease: (reservationId: string) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [group, setGroup] = useState("");
  const [qty, setQty] = useState(1);
  const [withAcc, setWithAcc] = useState(true);
  const rank = useCategoryRank();
  const ordered = orderLines(lines, rank);
  const groups = Array.from(new Set(lines.map((l) => l.group_label).filter(Boolean))) as string[];
  const selectedLine = lines.find((l) => l.id === selected) ?? null;

  // article cliqué dans l'encart inventaire : on sélectionne sa ligne si elle existe, sinon on affiche ses n° de série
  const picked = usePickedItem();
  const [pickedItem, setPickedItem] = useState<PanelItem | null>(null);
  const [prevPicked, setPrevPicked] = useState(picked);
  if (picked !== prevPicked) {
    setPrevPicked(picked);
    if (picked) {
      const line = lines.find((l) => l.item_id === picked.id && !l.parent_line_id);
      setSelected(line?.id ?? null);
      setPickedItem(line ? null : { id: picked.id, name: picked.name, serialized: picked.serialized });
    }
  }
  const panelItem: PanelItem | null = selectedLine
    ? { id: selectedLine.item_id, name: selectedLine.items?.name ?? "", serialized: !!selectedLine.items?.serialized }
    : pickedItem;

  const [proposal, setProposal] = useState<{ title: string; options: OptionRow[] } | null>(null);

  // après l'ajout d'un article : proposer ses articles optionnels (cartes, hotswap…)
  async function propose(itemId: string, mult: number) {
    const { data } = await db()
      .from("item_links")
      .select("child_item_id, quantity, sort_order, parent:parent_item_id(name), child:child_item_id(name)")
      .eq("parent_item_id", itemId)
      .eq("kind", "option")
      .order("sort_order");
    const rows = (data ?? []) as unknown as { child_item_id: string; quantity: number; parent: { name: string } | null; child: { name: string } | null }[];
    if (rows.length)
      setProposal({
        title: rows[0].parent?.name ?? "Options",
        options: rows.map((r) => ({ item_id: r.child_item_id, name: r.child?.name ?? "", quantity: r.quantity * mult })),
      });
  }

  async function addItem(itemId: string) {
    const mult = qty;
    const id = await onAdd(itemId, qty, group.trim() || null, withAcc);
    if (id) {
      setSelected(id);
      setPickedItem(null);
      void propose(itemId, mult);
    }
    setQty(1);
  }
  // double-clic dans l'encart inventaire = ajout direct
  useOnPickAdd((i) => void addItem(i.id));

  const loadedFor = (l: JobLine) => reservations.filter((r) => r.job_line_id === l.id && r.state !== "cancelled");

  const starts = groupStarts(ordered);

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
      <Card>
        <div className="mb-4 grid grid-cols-[1fr_70px_180px_auto] items-end gap-2">
          <ItemSearch
            onPick={(h) => addItem(h.id)}
          />
          <input className={inputCls} type="number" min={1} value={qty} onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))} title="Quantité" />
          <input className={inputCls} list="groups" placeholder="Groupe (ex: CAMÉRA A)" value={group} onChange={(e) => setGroup(e.target.value)} />
          <label className="flex items-center gap-1.5 whitespace-nowrap pb-2 text-xs font-semibold">
            <input type="checkbox" checked={withAcc} onChange={(e) => setWithAcc(e.target.checked)} /> + associés
          </label>
          <datalist id="groups">
            {groups.map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
        </div>

        {ordered.length === 0 ? (
          <Empty>Liste vide</Empty>
        ) : (
          <table className="grid-table">
            <thead>
              <tr>
                <th className="w-16">Qté</th>
                <th className="w-20">Chargé</th>
                <th>Article</th>
                <th>N° de série</th>
                <th className="w-36">Groupe</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {ordered.map((l) => {
                const loaded = loadedFor(l);
                const serialized = l.items?.serialized;
                const showGroupHeader = starts.has(l.id);
                return [
                  showGroupHeader && l.group_label ? (
                    <tr key={`g-${l.id}`}>
                      <td colSpan={6} className="pt-4 font-display text-base uppercase tracking-wide">
                        {l.group_label}
                      </td>
                    </tr>
                  ) : null,
                  <tr
                    key={l.id}
                    onClick={() => {
                      setSelected(l.id);
                      setPickedItem(null);
                    }}
                    className={`cursor-pointer ${selected === l.id ? "bg-[#cce0ff]" : "hover:bg-black/[0.03]"} ${l.parent_line_id ? "text-[12px] text-black/70" : "font-semibold"}`}
                  >
                    <td>
                      <input
                        type="number"
                        min={1}
                        className="w-14 rounded border border-transparent px-1 hover:border-black/30"
                        defaultValue={l.quantity}
                        key={`${l.id}-${l.quantity}`}
                        onClick={(e) => e.stopPropagation()}
                        onBlur={(e) => {
                          const v = Math.max(1, Number(e.target.value) || 1);
                          if (v !== l.quantity) onUpdateLine(l.id, { quantity: v });
                        }}
                      />
                    </td>
                    <td>
                      {serialized ? (
                        <Badge color={loaded.length >= l.quantity ? "#baf3db" : loaded.length > 0 ? "#f8e6a0" : "#ececec"}>
                          {loaded.length}/{l.quantity}
                        </Badge>
                      ) : (
                        <span className="text-[10px] font-bold text-black/40">QTÉ</span>
                      )}
                    </td>
                    <td className={l.parent_line_id ? "pl-6" : ""}>
                      {l.parent_line_id && <span className="mr-1 text-black/30">↳</span>}
                      {l.items?.name}
                    </td>
                    <td className="text-xs font-normal">{loaded.map((r) => r.devices?.serial_number).join(", ")}</td>
                    <td>
                      {!l.parent_line_id && (
                        <input
                          list="groups"
                          className="w-full rounded border border-transparent px-1 text-xs hover:border-black/30"
                          defaultValue={l.group_label ?? ""}
                          key={`${l.id}-${l.group_label}`}
                          onClick={(e) => e.stopPropagation()}
                          onBlur={(e) => e.target.value !== (l.group_label ?? "") && onUpdateLine(l.id, { group_label: e.target.value || null })}
                        />
                      )}
                    </td>
                    <td className="text-right">
                      <button
                        title="Retirer"
                        className="font-black hover:opacity-50"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (loaded.some((r) => r.state === "out")) return alert("Des unités de cette ligne sont sorties : faire le retour avant.");
                          onDeleteLine(l.id);
                          if (selected === l.id) setSelected(null);
                        }}
                      >
                        ×
                      </button>
                    </td>
                  </tr>,
                ];
              })}
            </tbody>
          </table>
        )}
      </Card>

      <Card title="N° de série" className="self-start lg:sticky lg:top-16">
        <SerialPanel
          job={job}
          item={panelItem}
          lineId={selectedLine?.id ?? null}
          reservations={reservations}
          onReserve={async (deviceId) => {
            if (!panelItem) return;
            const isNew = !selectedLine;
            const lineId = await onReserve(selectedLine?.id ?? null, panelItem.id, deviceId, group.trim() || null, withAcc);
            if (lineId) {
              setSelected(lineId);
              setPickedItem(null);
              if (isNew) {
                void propose(panelItem.id, 1);
              }
            }
          }}
          onRelease={onRelease}
          onAddQty={() => panelItem && addItem(panelItem.id)}
        />
      </Card>
      {proposal && (
        <OptionsModal
          title={proposal.title}
          options={proposal.options}
          onClose={() => setProposal(null)}
          onConfirm={async (rows) => {
            setProposal(null);
            for (const r of rows) await onAdd(r.item_id, r.quantity, group.trim() || null, withAcc);
          }}
        />
      )}
    </div>
  );
}
