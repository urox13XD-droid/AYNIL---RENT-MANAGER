"use client";

import { useEffect, useRef, useState } from "react";
import { ItemSearch } from "@/components/ItemSearch";
import { Badge, Card, Empty, inputCls } from "@/components/ui";
import { db } from "@/lib/supabase";
import { lineName, orderLines } from "@/lib/pricing";
import { usePickedItem, useOnPickAdd } from "@/lib/jobPicker";
import { useCategoryRank } from "@/lib/useCatalog";
import { copyLines, readClipboard, type JobActions } from "@/lib/useJobActions";
import type { Job, JobLine, Reservation } from "@/lib/types";
import { SerialPanel, type PanelItem } from "./SerialPanel";
import { OptionsModal, type OptionRow } from "./OptionsModal";
import { ItemTimeline } from "./ItemTimeline";
import { PlanningDock } from "./PlanningDock";

// bleus de l'écran (jamais imprimés)
const ROW_ITEM = "bg-[#c9dcf5]";
const ROW_ACC = "bg-[#e9f1fc]";
const ROW_SEL = "!bg-[#8db4ea]";

export function LinesTab({ job, lines, reservations, actions }: { job: Job; lines: JobLine[]; reservations: Reservation[]; actions: JobActions }) {
  const [selected, setSelected] = useState<string[]>([]); // lignes sélectionnées (multi)
  const [anchor, setAnchor] = useState<string | null>(null); // dernière ligne cliquée
  const [group, setGroup] = useState("");
  const [withAcc, setWithAcc] = useState(true);
  const [flash, setFlash] = useState<string | null>(null);
  const [proposal, setProposal] = useState<{ title: string; options: OptionRow[] } | null>(null);
  const rank = useCategoryRank();
  const ordered = orderLines(lines, rank);
  const groups = Array.from(new Set(lines.map((l) => l.group_label).filter(Boolean))) as string[];
  const current = lines.find((l) => l.id === anchor) ?? null;
  const g = () => group.trim() || null;

  // article cliqué dans l'encart inventaire : on sélectionne sa ligne si elle existe, sinon on affiche ses n° de série
  const picked = usePickedItem();
  const [pickedItem, setPickedItem] = useState<PanelItem | null>(null);
  const [prevPicked, setPrevPicked] = useState(picked);
  if (picked !== prevPicked) {
    setPrevPicked(picked);
    if (picked) {
      const line = lines.find((l) => l.item_id === picked.id && !l.parent_line_id);
      setAnchor(line?.id ?? null);
      setSelected(line ? [line.id] : []);
      setPickedItem(line ? null : { id: picked.id, name: picked.name, serialized: picked.serialized });
    }
  }
  const panelItem: PanelItem | null =
    current && current.item_id
      ? { id: current.item_id, name: current.items?.name ?? "", serialized: !!current.items?.serialized }
      : current
        ? null
        : pickedItem;

  const say = (m: string) => {
    setFlash(m);
    setTimeout(() => setFlash(null), 1800);
  };
  const selectOnly = (id: string | null) => {
    setAnchor(id);
    setSelected(id ? [id] : []);
    if (id) setPickedItem(null);
  };

  // après l'ajout d'un article : proposer ses articles optionnels (cartes, hotswap…)
  async function propose(itemId: string, mult: number) {
    const { data } = await db()
      .from("item_links")
      .select("child_item_id, quantity, parent:parent_item_id(name), child:child_item_id(name)")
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

  async function addItem(itemId: string, qty: number) {
    const id = await actions.add(itemId, qty, g(), withAcc);
    if (id) {
      selectOnly(id);
      void propose(itemId, qty);
    }
  }
  // double-clic ou bouton Ajouter dans l'encart inventaire
  useOnPickAdd((i, qty) => void addItem(i.id, qty));

  const selectedLines = () => ordered.filter((l) => selected.includes(l.id));
  function doCopy() {
    const n = copyLines(selectedLines());
    if (n) say(`${n} ligne${n > 1 ? "s" : ""} copiée${n > 1 ? "s" : ""}`);
  }
  async function doPaste() {
    const rows = readClipboard();
    if (!rows.length) return say("Rien à coller");
    await actions.paste(rows);
    say(`${rows.length} ligne${rows.length > 1 ? "s" : ""} collée${rows.length > 1 ? "s" : ""}`);
  }
  async function doDelete() {
    const sel = selectedLines();
    if (!sel.length) return;
    const out = sel.some((l) => reservations.some((r) => r.job_line_id === l.id && r.state === "out"));
    if (out) return say("Des unités sont sorties : faire le retour avant");
    await actions.remove(sel.map((l) => l.id));
    selectOnly(null);
  }
  async function doAddCustom() {
    // sous la ligne sélectionnée ; si c'est un associé, sous son article (après tous ses associés)
    const after = current ? (current.parent_line_id ? (lines.find((l) => l.id === current.parent_line_id) ?? null) : current) : null;
    const id = await actions.addCustom(g(), after);
    if (id) selectOnly(id);
  }

  // raccourcis clavier (hors champs de saisie) : Ctrl/Cmd + C, V, Z — Suppr
  const keys = useRef({ doCopy, doPaste, doDelete, undo: actions.undo });
  useEffect(() => {
    keys.current = { doCopy, doPaste, doDelete, undo: actions.undo };
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable=true]") || document.querySelector("[role=dialog]")) return;
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      if (mod && k === "c") {
        e.preventDefault();
        keys.current.doCopy();
      } else if (mod && k === "v") {
        e.preventDefault();
        void keys.current.doPaste();
      } else if (mod && k === "z") {
        e.preventDefault();
        void keys.current.undo();
      } else if (k === "delete" || k === "backspace") {
        e.preventDefault();
        void keys.current.doDelete();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  function clickRow(e: React.MouseEvent, id: string) {
    if (e.shiftKey && anchor) {
      const ids = ordered.map((l) => l.id);
      const [a, b] = [ids.indexOf(anchor), ids.indexOf(id)].sort((x, y) => x - y);
      setSelected(ids.slice(a, b + 1));
    } else if (e.metaKey || e.ctrlKey) {
      setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
      setAnchor(id);
    } else selectOnly(id);
    setPickedItem(null);
  }

  const loadedFor = (l: JobLine) => reservations.filter((r) => r.job_line_id === l.id && r.state !== "cancelled");
  const cell = "w-full rounded border border-transparent bg-transparent px-1 hover:border-black/30 focus:border-black focus:bg-white";

  const tools: { label: string; title: string; on: () => void; disabled?: boolean }[] = [
    { label: "⧉", title: "Copier (Ctrl+C)", on: doCopy, disabled: !selected.length },
    { label: "📋", title: "Coller (Ctrl+V)", on: () => void doPaste() },
    { label: "+", title: "Ajouter une ligne libre (hors inventaire)", on: () => void doAddCustom() },
    { label: "🗑", title: "Supprimer (Suppr)", on: () => void doDelete(), disabled: !selected.length },
    { label: "↶", title: "Annuler (Ctrl+Z)", on: () => void actions.undo(), disabled: !actions.canUndo },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 lg:grid-cols-[46px_1fr_300px]">
        {/* barre d'outils */}
        <div className="flex flex-row gap-2 self-start lg:sticky lg:top-16 lg:flex-col">
          {tools.map((t) => (
            <button
              key={t.title}
              title={t.title}
              onClick={t.on}
              disabled={t.disabled}
              className="flex h-10 w-10 items-center justify-center rounded-lg border-[2.5px] border-black bg-white text-lg font-black shadow-comic-sm transition hover:bg-black hover:text-white disabled:opacity-30 disabled:hover:bg-white disabled:hover:text-black"
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* liste */}
        <Card className="min-w-0">
          <div className="mb-3 grid grid-cols-[1fr_200px_auto] items-center gap-2">
            <ItemSearch onPick={(h) => void addItem(h.id, 1)} />
            <input className={inputCls} list="groups" placeholder="Groupe (CAMÉRA A…)" value={group} onChange={(e) => setGroup(e.target.value)} />
            <label className="flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold">
              <input type="checkbox" checked={withAcc} onChange={(e) => setWithAcc(e.target.checked)} /> + associés
            </label>
            <datalist id="groups">
              {groups.map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
          </div>
          {flash && <div className="mb-2 rounded-md bg-black px-2 py-1 text-xs font-bold text-white">{flash}</div>}

          {ordered.length === 0 ? (
            <Empty>Liste vide</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="grid-table compact w-full select-none">
                <thead>
                  <tr>
                    <th className="w-24">Groupe</th>
                    <th className="w-12">Qté</th>
                    <th className="w-12">Chargé</th>
                    <th className="min-w-[320px]">Article</th>
                    <th className="w-24">N° de série</th>
                    <th className="w-36">Commentaire</th>
                    <th className="w-16 text-right">Remise %</th>
                    <th className="w-20 text-right">Prix / j</th>
                  </tr>
                </thead>
                <tbody>
                  {ordered.map((l) => {
                    const acc = !!l.parent_line_id;
                    const loaded = loadedFor(l);
                    const sel = selected.includes(l.id);
                    return (
                      <tr
                        key={l.id}
                        onMouseDown={(e) => {
                          if ((e.target as HTMLElement).closest("input")) return;
                          clickRow(e, l.id);
                        }}
                        className={`cursor-default ${acc ? `${ROW_ACC} text-[11.5px]` : `${ROW_ITEM} text-[12.5px] font-semibold`} ${sel ? ROW_SEL : ""}`}
                      >
                        <td className="text-[11px] font-normal">
                          {acc ? (
                            <span className="pl-1 text-black/50">Associé</span>
                          ) : (
                            <input
                              list="groups"
                              className={cell}
                              defaultValue={l.group_label ?? ""}
                              key={`${l.id}-g-${l.group_label}`}
                              onBlur={(e) => e.target.value !== (l.group_label ?? "") && void actions.update(l.id, { group_label: e.target.value || null })}
                            />
                          )}
                        </td>
                        <td>
                          <input
                            type="number"
                            min={1}
                            className={`${cell} w-12`}
                            defaultValue={l.quantity}
                            key={`${l.id}-q-${l.quantity}`}
                            onFocus={() => selectOnly(l.id)}
                            onBlur={(e) => {
                              const v = Math.max(1, Number(e.target.value) || 1);
                              if (v !== l.quantity) void actions.update(l.id, { quantity: v });
                            }}
                          />
                        </td>
                        <td>
                          {l.items?.serialized ? (
                            <Badge className="!py-0 !text-[9px]" color={loaded.length >= l.quantity ? "#baf3db" : loaded.length > 0 ? "#f8e6a0" : "#ffffff"}>
                              {loaded.length}/{l.quantity}
                            </Badge>
                          ) : null}
                        </td>
                        <td className={`max-w-0 truncate whitespace-nowrap ${acc ? "pl-5" : ""}`} title={lineName(l)}>
                          {l.item_id ? (
                            lineName(l)
                          ) : (
                            <input
                              className={`${cell} italic`}
                              defaultValue={l.custom_name ?? ""}
                              key={`${l.id}-n-${l.custom_name}`}
                              onFocus={() => selectOnly(l.id)}
                              onBlur={(e) => e.target.value.trim() && e.target.value !== l.custom_name && void actions.update(l.id, { custom_name: e.target.value.trim() })}
                            />
                          )}
                        </td>
                        <td className="max-w-0 truncate whitespace-nowrap text-[11px] font-normal">{loaded.map((r) => r.devices?.serial_number).join(", ")}</td>
                        <td>
                          <input
                            className={`${cell} text-[11px] font-normal`}
                            defaultValue={l.comment ?? ""}
                            key={`${l.id}-c-${l.comment}`}
                            onFocus={() => selectOnly(l.id)}
                            onBlur={(e) => e.target.value !== (l.comment ?? "") && void actions.update(l.id, { comment: e.target.value || null })}
                          />
                        </td>
                        <td>
                          {!acc && (
                            <input
                              type="number"
                              min={0}
                              max={100}
                              className={`${cell} text-right`}
                              defaultValue={Number(l.discount_pct) || ""}
                              placeholder="0"
                              key={`${l.id}-d-${l.discount_pct}`}
                              onFocus={() => selectOnly(l.id)}
                              onBlur={(e) => {
                                const v = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                                if (v !== Number(l.discount_pct)) void actions.update(l.id, { discount_pct: v });
                              }}
                            />
                          )}
                        </td>
                        <td>
                          {!acc && (
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              className={`${cell} text-right`}
                              defaultValue={l.unit_price ?? ""}
                              placeholder={String(l.items?.daily_rate ?? 0)}
                              key={`${l.id}-p-${l.unit_price}`}
                              onFocus={() => selectOnly(l.id)}
                              onBlur={(e) => {
                                const v = e.target.value === "" ? null : Number(e.target.value);
                                if (v !== l.unit_price) void actions.update(l.id, { unit_price: v });
                              }}
                            />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="mt-2 text-[10px] text-black/40">Clic, Maj+clic, Ctrl/Cmd+clic pour sélectionner · Ctrl+C / Ctrl+V / Ctrl+Z · Suppr</div>
        </Card>

        {/* n° de série */}
        <Card title="N° de série" className="self-start lg:sticky lg:top-16">
          <SerialPanel
            job={job}
            item={panelItem}
            lineId={current?.item_id ? current.id : null}
            reservations={reservations}
            onReserve={async (deviceId) => {
              if (!panelItem) return;
              const isNew = !current;
              const lineId = await actions.reserve(current?.id ?? null, panelItem.id, deviceId, g(), withAcc);
              if (lineId) {
                selectOnly(lineId);
                if (isNew) void propose(panelItem.id, 1);
              }
            }}
            onRelease={(rid) => void actions.release(rid)}
            onAddQty={() => panelItem && void addItem(panelItem.id, 1)}
          />
        </Card>
      </div>

      {/* planning de l'article sélectionné : ancré en bas de l'écran, redimensionnable */}
      <PlanningDock>
        <ItemTimeline job={job} itemId={panelItem?.id ?? null} itemName={panelItem?.name ?? ""} serialized={!!panelItem?.serialized} />
      </PlanningDock>

      {proposal && (
        <OptionsModal
          title={proposal.title}
          options={proposal.options}
          onClose={() => setProposal(null)}
          onConfirm={async (rows) => {
            setProposal(null);
            await actions.addMany(rows, g(), withAcc);
          }}
        />
      )}
    </div>
  );
}
