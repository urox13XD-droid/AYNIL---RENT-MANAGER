"use client";

import { useEffect, useRef, useState } from "react";
import { Badge, Card, Empty } from "@/components/ui";
import { db } from "@/lib/supabase";
import { lineName, orderLines } from "@/lib/pricing";
import { usePickedItem, useOnPickAdd } from "@/lib/jobPicker";
import { useCategoryRank } from "@/lib/useCatalog";
import { copyLines, readClipboard, type JobActions } from "@/lib/useJobActions";
import type { Job, JobGroup, JobLine, Reservation } from "@/lib/types";
import { SerialPanel, type PanelItem } from "./SerialPanel";
import { OptionsModal, type OptionRow } from "./OptionsModal";
import { ItemTimeline } from "./ItemTimeline";
import { PlanningDock } from "./PlanningDock";
import { IconCopy, IconGroup, IconLine, IconPaste, IconReturn, IconSwap, IconTrash, IconUndo } from "@/components/icons";
import { SwapModal } from "./SwapModal";

// bleus de l'écran (jamais imprimés)
const ROW_ITEM = "bg-[#c9dcf5]";
const ROW_ACC = "bg-[#e9f1fc]";
const ROW_SEL = "!bg-[#8db4ea]";
const ROW_GROUP = "bg-[#1f3b63] text-white";

export function LinesTab({
  job,
  lines,
  groups,
  reservations,
  actions,
}: {
  job: Job;
  lines: JobLine[];
  groups: JobGroup[];
  reservations: Reservation[];
  actions: JobActions;
}) {
  const [selected, setSelected] = useState<string[]>([]); // lignes sélectionnées (multi)
  const [anchor, setAnchor] = useState<string | null>(null); // dernière ligne cliquée
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null); // ligne de groupe sélectionnée
  const [activeGroup, setActiveGroup] = useState<string | null>(null); // groupe où vont les ajouts
  const [renaming, setRenaming] = useState<string | null>(null);
  const [rangeStart, setRangeStart] = useState<string | null>(null); // début d'une sélection Maj
  const qtyTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const [flash, setFlash] = useState<string | null>(null);
  const [mode, setMode] = useState<"none" | "return" | "swap">("none"); // retour partiel / échange (double-clic sur une ligne)
  const [swapLine, setSwapLine] = useState<JobLine | null>(null);
  const [proposal, setProposal] = useState<{ title: string; options: OptionRow[] } | null>(null);
  const rank = useCategoryRank();
  const ordered = orderLines(lines, rank);
  // à l'ouverture du job : premier article de la liste sélectionné (planning déjà affiché)
  const [autoPicked, setAutoPicked] = useState(false);
  if (!autoPicked && ordered.length) {
    setAutoPicked(true);
    const first = ordered.find((l) => l.item_id);
    if (first && !anchor) {
      setAnchor(first.id);
      setSelected([first.id]);
      setRangeStart(first.id);
    }
  }
  const current = lines.find((l) => l.id === anchor) ?? null;
  const g = () => (activeGroup && groups.some((x) => x.id === activeGroup) ? activeGroup : null);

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

  const say = (m: string, ms = 1800) => {
    setFlash(m);
    setTimeout(() => setFlash(null), ms);
  };
  async function lineAction(l: JobLine) {
    if (!l.item_id) return;
    if (mode === "return") {
      await actions.returnLine(l.id, !!l.returned_at);
    } else if (mode === "swap") {
      if (l.returned_at) return say("Line already returned", 3500);
      setSwapLine(l);
    }
  }
  const selectOnly = (id: string | null) => {
    setSelectedGroup(null);
    if (id) setActiveGroup(lines.find((l) => l.id === id)?.group_id ?? null);
    setRangeStart(id);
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
    const id = await actions.add(itemId, qty, g());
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
    await actions.paste(rows, g());
    say(`${rows.length} ligne${rows.length > 1 ? "s" : ""} collée${rows.length > 1 ? "s" : ""}`);
  }
  async function doDelete() {
    if (selectedGroup && !selected.length) {
      const grp = groups.find((x) => x.id === selectedGroup);
      const n = lines.filter((l) => l.group_id === selectedGroup && !l.parent_line_id).length;
      if (grp && confirm(`Supprimer le groupe « ${grp.name} »${n ? ` et ses ${n} article${n > 1 ? "s" : ""}` : ""} ?`)) {
        await actions.removeGroup(grp.id);
        setSelectedGroup(null);
        setActiveGroup(null);
      }
      return;
    }
    const sel = selectedLines();
    if (!sel.length) return;
    const out = sel.some((l) => reservations.some((r) => r.job_line_id === l.id && r.state === "out"));
    if (out) return say("Des unités sont sorties : faire le retour avant");
    await actions.remove(sel.map((l) => l.id));
    selectOnly(null);
  }
  async function doAddGroup() {
    const id = await actions.addGroup();
    if (id) {
      setSelected([]);
      setAnchor(null);
      setSelectedGroup(id);
      setActiveGroup(id);
      setRenaming(id);
    }
  }
  function selectGroup(id: string) {
    setSelected([]);
    setAnchor(null);
    setPickedItem(null);
    setSelectedGroup(id);
    setActiveGroup(id);
  }

  async function doAddCustom() {
    // sous la ligne sélectionnée ; si c'est un associé, sous son article (après tous ses associés)
    const after = current ? (current.parent_line_id ? (lines.find((l) => l.id === current.parent_line_id) ?? null) : current) : null;
    const id = await actions.addCustom(g(), after);
    if (id) selectOnly(id);
  }

  // rangées affichées : lignes sans groupe, puis chaque groupe (même vide) suivi de ses lignes
  type RowT = { kind: "group"; group: JobGroup } | { kind: "line"; line: JobLine };
  const rows: RowT[] = [
    ...ordered.filter((l) => !l.group_id || !groups.some((x) => x.id === l.group_id)).map((line) => ({ kind: "line" as const, line })),
    ...groups.flatMap((grp) => [
      { kind: "group" as const, group: grp },
      ...ordered.filter((l) => l.group_id === grp.id).map((line) => ({ kind: "line" as const, line })),
    ]),
  ];

  // ordre d'affichage des lignes (groupes compris)
  const displayIds = () => rows.filter((r) => r.kind === "line").map((r) => (r as { line: JobLine }).line.id);
  const rangeIds = (a: string, b: string) => {
    const ids = displayIds();
    const [i, j] = [ids.indexOf(a), ids.indexOf(b)].sort((x, y) => x - y);
    return i < 0 ? [b] : ids.slice(i, j + 1);
  };
  // flèches : ligne précédente / suivante ; avec Maj : étend la sélection
  function move(dir: 1 | -1, extend: boolean) {
    const ids = displayIds();
    if (!ids.length) return;
    const idx = anchor ? ids.indexOf(anchor) : -1;
    const next = ids[idx < 0 ? (dir > 0 ? 0 : ids.length - 1) : Math.min(ids.length - 1, Math.max(0, idx + dir))];
    if (extend) {
      setSelected(rangeIds(rangeStart ?? anchor ?? next, next));
      setAnchor(next);
      setSelectedGroup(null);
      setPickedItem(null);
    } else selectOnly(next);
    document.querySelector(`[data-line="${next}"]`)?.scrollIntoView({ block: "nearest" });
  }
  function selectAll() {
    const ids = displayIds();
    setSelected(ids);
    setSelectedGroup(null);
    if (ids.length) {
      setRangeStart(ids[0]);
      setAnchor(ids[ids.length - 1]);
    }
  }

  // raccourcis clavier (hors champs de saisie), Mac (Cmd) et PC (Ctrl) :
  // C copier, V coller, Z annuler, A tout sélectionner — Suppr / Retour arrière — flèches (+ Maj) — Échap
  const keys = useRef({ doCopy, doPaste, doDelete, undo: actions.undo, move, selectAll, clear: () => selectOnly(null) });
  useEffect(() => {
    keys.current = { doCopy, doPaste, doDelete, undo: actions.undo, move, selectAll, clear: () => selectOnly(null) };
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
      } else if (mod && k === "a") {
        e.preventDefault();
        keys.current.selectAll();
      } else if (k === "arrowdown" || k === "arrowup") {
        e.preventDefault();
        keys.current.move(k === "arrowdown" ? 1 : -1, e.shiftKey);
      } else if (k === "escape") {
        keys.current.clear();
      } else if (k === "delete" || k === "backspace") {
        e.preventDefault();
        void keys.current.doDelete();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  function clickRow(e: React.MouseEvent, id: string) {
    if (e.shiftKey && (rangeStart || anchor)) {
      e.preventDefault();
      setSelected(rangeIds((rangeStart ?? anchor)!, id));
      setAnchor(id);
    } else if (e.metaKey || e.ctrlKey) {
      setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
      setAnchor(id);
      setRangeStart(id);
    } else selectOnly(id);
    setSelectedGroup(null);
    setActiveGroup(lines.find((l) => l.id === id)?.group_id ?? null);
    setPickedItem(null);
  }


  const backWithLine = (l: JobLine, r: Reservation) => r.state === "returned" && !!l.returned_at && r.returned_at === l.returned_at;
  const loadedFor = (l: JobLine) => reservations.filter((r) => r.job_line_id === l.id && (r.state === "reserved" || r.state === "out" || backWithLine(l, r)));
  // n° de série sortis par un échange (affichés barrés)
  const swappedOut = (l: JobLine) => reservations.filter((r) => r.job_line_id === l.id && r.state === "returned" && !!r.ends_early && !backWithLine(l, r));
  const dm = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
  const cell = "w-full rounded border border-transparent bg-transparent px-1 hover:border-black/30 focus:border-black focus:bg-white";

  const tools: { icon: React.ReactNode; label: string; title: string; on: () => void; disabled?: boolean }[] = [
    { icon: <IconCopy />, label: "Copy", title: "Copy", on: doCopy, disabled: !selected.length },
    { icon: <IconPaste />, label: "Paste", title: "Paste", on: () => void doPaste() },
    { icon: <IconLine />, label: "Line", title: "Free line", on: () => void doAddCustom() },
    { icon: <IconGroup />, label: "Group", title: "New group", on: () => void doAddGroup() },
    { icon: <IconTrash />, label: "Delete", title: "Delete", on: () => void doDelete(), disabled: !selected.length && !selectedGroup },
    { icon: <IconUndo />, label: "Undo", title: "Undo", on: () => void actions.undo(), disabled: !actions.canUndo },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 lg:grid-cols-[56px_1fr_300px]">
        {/* barre d'outils */}
        <div className="flex flex-row gap-2 self-start lg:sticky lg:top-16 lg:flex-col">
          {tools.map((t) => (
            <button
              key={t.title}
              title={t.title}
              onClick={t.on}
              disabled={t.disabled}
              className="flex w-14 flex-col items-center gap-0.5 rounded-lg border-[2.5px] border-black bg-white py-1.5 shadow-comic-sm transition hover:bg-black hover:text-white disabled:opacity-30 disabled:hover:bg-white disabled:hover:text-black"
            >
              {t.icon}
              <span className="text-[9px] font-bold uppercase tracking-wide">{t.label}</span>
            </button>
          ))}
          <div className="my-1 hidden border-t-2 border-black/20 lg:block" />
          {(
            [
              { m: "return", icon: <IconReturn />, label: "Return", title: "Partial return" },
              { m: "swap", icon: <IconSwap />, label: "Swap", title: "Swap" },
            ] as const
          ).map((t) => (
            <button
              key={t.m}
              title={t.title}
              onClick={() => setMode(mode === t.m ? "none" : t.m)}
              className={`flex w-14 flex-col items-center gap-0.5 rounded-lg border-[2.5px] border-black py-1.5 shadow-comic-sm transition ${
                mode === t.m ? "bg-black text-white" : "bg-white hover:bg-black/10"
              }`}
            >
              {t.icon}
              <span className="text-[9px] font-bold uppercase tracking-wide">{t.label}</span>
            </button>
          ))}
        </div>

        {/* liste */}
        <Card className="min-w-0">
          {flash && <div className="mb-2 rounded-md bg-black px-2 py-1 text-xs font-bold text-white">{flash}</div>}

          {rows.length === 0 ? (
            <Empty>Liste vide</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="grid-table compact w-full select-none">
                <thead>
                  <tr>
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
                  {rows.map((row) => {
                    if (row.kind === "group") {
                      const grp = row.group;
                      const n = lines.filter((l) => l.group_id === grp.id && !l.parent_line_id).length;
                      const sel = selectedGroup === grp.id;
                      return (
                        <tr
                          key={`g-${grp.id}`}
                          onMouseDown={(e) => !(e.target as HTMLElement).closest("input") && selectGroup(grp.id)}
                          onDoubleClick={() => setRenaming(grp.id)}
                          className={`${ROW_GROUP} ${sel ? "outline outline-[3px] outline-[#8db4ea]" : ""}`}
                        >
                          <td colSpan={5} className="py-1 font-display text-[14px] uppercase tracking-wide">
                            {renaming === grp.id ? (
                              <input
                                autoFocus
                                className="w-72 rounded border border-white bg-white px-1 text-black"
                                defaultValue={grp.name}
                                onFocus={(e) => e.target.select()}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                                  if (e.key === "Escape") setRenaming(null);
                                }}
                                onBlur={(e) => {
                                  setRenaming(null);
                                  const v = e.target.value.trim();
                                  if (v && v !== grp.name) void actions.updateGroup(grp.id, { name: v });
                                }}
                              />
                            ) : (
                              <span>
                                {grp.name} <span className="font-sans text-[10px] font-bold opacity-60">{n}</span>
                              </span>
                            )}
                          </td>
                          <td className="text-right text-[10px] uppercase opacity-70">Remise groupe</td>
                          <td>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              className={`${cell} text-right text-black`}
                              style={{ background: "white" }}
                              defaultValue={Number(grp.discount_pct) || ""}
                              key={`${grp.id}-d-${grp.discount_pct}`}
                              onBlur={(e) => {
                                const v = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                                if (v !== Number(grp.discount_pct)) void actions.updateGroup(grp.id, { discount_pct: v });
                              }}
                            />
                          </td>
                          <td />
                        </tr>
                      );
                    }
                    const l = row.line;
                    const acc = !!l.parent_line_id;
                    const loaded = loadedFor(l);
                    const sel = selected.includes(l.id);
                    return (
                      <tr
                        key={l.id}
                        data-line={l.id}
                        onMouseDown={(e) => {
                          if ((e.target as HTMLElement).closest("input")) return;
                          clickRow(e, l.id);
                        }}
                        onDoubleClick={(e) => {
                          if (mode === "none" || (e.target as HTMLElement).closest("input")) return;
                          void lineAction(l);
                        }}
                        className={`${mode !== "none" && l.item_id ? "cursor-pointer" : "cursor-default"} ${l.returned_at ? "opacity-50" : ""} ${acc ? `${ROW_ACC} text-[11.5px]` : `${ROW_ITEM} text-[12.5px] font-semibold`} ${sel ? ROW_SEL : ""}`}
                      >
                        <td>
                          <input
                            type="number"
                            min={1}
                            className={`${cell} w-12 text-center`}
                            defaultValue={l.quantity}
                            key={`${l.id}-q-${l.quantity}`}
                            onFocus={() => selectOnly(l.id)}
                            onChange={(e) => {
                              // enregistré dès que la saisie s'arrête (planning à jour sans changer de ligne)
                              const v = Math.max(1, Number(e.target.value) || 1);
                              clearTimeout(qtyTimers.current[l.id]);
                              qtyTimers.current[l.id] = setTimeout(() => v !== l.quantity && void actions.update(l.id, { quantity: v }), 450);
                            }}
                            onKeyDown={(e) => {
                              // flèches haut / bas : +1 / −1
                              if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                              e.preventDefault();
                              const el = e.currentTarget;
                              el.value = String(Math.max(1, (Number(el.value) || 1) + (e.key === "ArrowUp" ? 1 : -1)));
                              el.dispatchEvent(new Event("input", { bubbles: true }));
                              const v = Number(el.value);
                              clearTimeout(qtyTimers.current[l.id]);
                              qtyTimers.current[l.id] = setTimeout(() => v !== l.quantity && void actions.update(l.id, { quantity: v }), 450);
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
                            <>
                              {lineName(l)}
                              {l.returned_at && (
                                <span className="ml-2 inline-flex items-center gap-0.5 rounded bg-black px-1 align-middle text-[9px] font-bold uppercase text-white">
                                  <IconReturn className="h-3 w-3" /> {dm(l.returned_at)}
                                </span>
                              )}
                            </>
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
                        <td className="max-w-0 truncate whitespace-nowrap text-[11px] font-normal">
                          {swappedOut(l).map((r) => (
                            <span key={r.id} className="mr-1 text-black/40 line-through">
                              {r.devices?.serial_number}
                            </span>
                          ))}
                          {swappedOut(l).length > 0 && <IconSwap className="mr-1 inline h-3 w-3 align-[-2px]" />}
                          {loaded.map((r) => r.devices?.serial_number).join(", ")}
                        </td>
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
        </Card>

        {/* n° de série */}
        <Card title="Serial numbers" className="self-start lg:sticky lg:top-16">
          <SerialPanel
            job={job}
            item={panelItem}
            lineId={current?.item_id ? current.id : null}
            reservations={reservations}
            onReserve={async (deviceId) => {
              if (!panelItem) return;
              const isNew = !current;
              const lineId = await actions.reserve(current?.id ?? null, panelItem.id, deviceId, g());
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
        <ItemTimeline
          job={job}
          itemId={panelItem?.id ?? null}
          itemName={panelItem?.name ?? ""}
          serialized={!!panelItem?.serialized}
          refreshKey={lines
            .filter((l) => l.item_id === panelItem?.id)
            .map((l) => l.quantity)
            .join(",")}
        />
      </PlanningDock>

      {swapLine && (
        <SwapModal
          job={job}
          line={swapLine}
          reservations={reservations.filter((r) => r.job_line_id === swapLine.id && (r.state === "reserved" || r.state === "out"))}
          onSwap={(fromDevice, toItem, toDevice) => actions.swap(swapLine.id, fromDevice, toItem, toDevice)}
          onClose={() => setSwapLine(null)}
          onDone={() => {
            setSwapLine(null);
            say("Swapped");
          }}
        />
      )}

      {proposal && (
        <OptionsModal
          title={proposal.title}
          options={proposal.options}
          onClose={() => setProposal(null)}
          onConfirm={async (rows) => {
            setProposal(null);
            await actions.addMany(rows, g());
          }}
        />
      )}
    </div>
  );
}
