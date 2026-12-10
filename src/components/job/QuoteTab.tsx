"use client";

import { Fragment, useState } from "react";
import { Button, Card, Empty, Field, inputCls } from "@/components/ui";
import { computeQuote, groupName, groupStarts, lineName, orderLines } from "@/lib/pricing";
import { eur } from "@/lib/format";
import { useCategoryRank } from "@/lib/useCatalog";
import type { JobLine, Quote } from "@/lib/types";

export function QuoteTab({
  lines,
  quotes,
  onCreate,
  onUpdate,
  onDelete,
  onUpdateLine,
}: {
  lines: JobLine[];
  quotes: Quote[];
  onCreate: (from?: Quote) => void;
  onUpdate: (id: string, patch: Partial<Quote>) => void;
  onDelete: (id: string) => void;
  onUpdateLine: (id: string, patch: Partial<JobLine>) => void;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = quotes.find((q) => q.id === activeId) ?? quotes[0] ?? null;
  const rank = useCategoryRank();
  const [draft, setDraft] = useState<Quote | null>(active);
  const [prevActive, setPrevActive] = useState<Quote | null>(active);
  // les réglages suivent le devis enregistré (changement d'option ou modif d'un autre poste)
  if (active !== prevActive) {
    setPrevActive(active);
    setDraft(active);
  }

  if (!active || !draft) {
    return (
      <Card>
        <Empty>
          Aucun devis pour ce job.{" "}
          <button className="font-bold underline" onClick={() => onCreate()}>
            Créer l&apos;option A
          </button>
        </Empty>
      </Card>
    );
  }

  const totals = computeQuote(orderLines(lines, rank), draft);
  const starts = groupStarts(totals.lines);
  const set = <K extends keyof Quote>(k: K, v: Quote[K]) => setDraft({ ...draft, [k]: v });
  const commit = (patch: Partial<Quote>) => onUpdate(draft.id, patch);
  const num = (v: string) => (v === "" ? 0 : Number(v));

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
      <Card
        title={
          <span className="flex flex-wrap gap-1.5">
            {quotes.map((q) => (
              <button
                key={q.id}
                onClick={() => setActiveId(q.id)}
                className={`rounded-md border-2 border-black px-2 py-0.5 text-sm ${q.id === active.id ? "bg-black text-white" : ""}`}
              >
                {q.label}
              </button>
            ))}
          </span>
        }
        actions={
          <>
            <Button size="sm" onClick={() => onCreate(active)}>
              Dupliquer en nouvelle option
            </Button>
            <Button size="sm" variant="solid" onClick={() => window.open(`/print/devis/${active.id}`, "_blank")}>
              Imprimer / PDF
            </Button>
          </>
        }
      >
        <table className="grid-table">
          <thead>
            <tr>
              <th>Article</th>
              <th className="w-14 text-right">Qté</th>
              <th className="w-28 text-right">P.U./jour</th>
              <th className="w-20 text-right">Remise %</th>
              <th className="w-16 text-center">Inclus</th>
              <th className="w-28 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {totals.lines.map((l) => (
              <Fragment key={l.id}>
              {starts.has(l.id) && groupName(l) && (
                <tr className="bg-[#1f3b63] text-white">
                  <td colSpan={6} className="py-1 font-display text-[14px] uppercase tracking-wide">
                    {groupName(l)}
                  </td>
                </tr>
              )}
              <tr className={l.isAccessory ? "bg-[#e9f1fc] text-[12px] text-black/70" : "bg-[#c9dcf5] font-semibold"}>
                <td className={l.isAccessory ? "pl-6" : ""}>{lineName(l)}</td>
                <td className="text-right">{l.quantity}</td>
                <td className="text-right">
                  <input
                    type="number"
                    step="0.01"
                    className="w-24 rounded border border-transparent bg-transparent px-1 text-right hover:border-black/30 focus:bg-white"
                    placeholder={String(l.items?.daily_rate ?? 0)}
                    defaultValue={l.unit_price ?? ""}
                    key={`${l.id}-${l.unit_price}`}
                    onBlur={(e) => onUpdateLine(l.id, { unit_price: e.target.value === "" ? null : Number(e.target.value) })}
                  />
                </td>
                <td className="text-right">
                  <input
                    type="number"
                    step="1"
                    className="w-16 rounded border border-transparent bg-transparent px-1 text-right hover:border-black/30 focus:bg-white"
                    defaultValue={l.discount_pct}
                    key={`${l.id}-d-${l.discount_pct}`}
                    onBlur={(e) => onUpdateLine(l.id, { discount_pct: num(e.target.value) })}
                  />
                </td>
                <td className="text-center">
                  <input type="checkbox" checked={l.is_free} onChange={(e) => onUpdateLine(l.id, { is_free: e.target.checked })} />
                </td>
                <td className="text-right">{eur(l.total)}</td>
              </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </Card>

      <Card title="Réglages" className="self-start">
        <div className="flex flex-col gap-3 text-sm">
          <Field label="Nom de l'option">
            <input className={inputCls} value={draft.label} onChange={(e) => set("label", e.target.value)} onBlur={() => commit({ label: draft.label })} />
          </Field>
          <Field label="Jours facturés">
            <input
              className={inputCls}
              type="number"
              step="0.5"
              value={draft.billable_days}
              onChange={(e) => set("billable_days", num(e.target.value))}
              onBlur={() => commit({ billable_days: draft.billable_days })}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Remise globale %">
              <input
                className={inputCls}
                type="number"
                value={draft.discount_pct}
                onChange={(e) => set("discount_pct", num(e.target.value))}
                onBlur={() => commit({ discount_pct: draft.discount_pct })}
              />
            </Field>
            <Field label="Assurance %">
              <input
                className={inputCls}
                type="number"
                value={draft.insurance_pct}
                onChange={(e) => set("insurance_pct", num(e.target.value))}
                onBlur={() => commit({ insurance_pct: draft.insurance_pct })}
              />
            </Field>
            <Field label="Prix forfaitaire HT">
              <input
                className={inputCls}
                type="number"
                step="0.01"
                value={draft.fixed_total ?? ""}
                onChange={(e) => set("fixed_total", e.target.value === "" ? null : Number(e.target.value))}
                onBlur={() => commit({ fixed_total: draft.fixed_total })}
              />
            </Field>
            <Field label="TVA %">
              <input className={inputCls} type="number" value={draft.vat_pct} onChange={(e) => set("vat_pct", num(e.target.value))} onBlur={() => commit({ vat_pct: draft.vat_pct })} />
            </Field>
          </div>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={draft.show_unit_price}
              onChange={(e) => {
                set("show_unit_price", e.target.checked);
                commit({ show_unit_price: e.target.checked });
              }}
            />
            Afficher les prix unitaires
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={draft.show_accessories}
              onChange={(e) => {
                set("show_accessories", e.target.checked);
                commit({ show_accessories: e.target.checked });
              }}
            />
            Afficher les articles associés
          </label>
          <Field label="Notes">
            <textarea className={inputCls} rows={2} value={draft.notes ?? ""} onChange={(e) => set("notes", e.target.value)} onBlur={() => commit({ notes: draft.notes })} />
          </Field>

          <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 border-t-2 border-black pt-3">
            <dt>Sous-total</dt>
            <dd className="text-right">{eur(totals.subtotal)}</dd>
            {totals.discount > 0 && (
              <>
                <dt>Remise {draft.discount_pct} %</dt>
                <dd className="text-right">− {eur(totals.discount)}</dd>
              </>
            )}
            {totals.insurance > 0 && (
              <>
                <dt>Assurance {draft.insurance_pct} %</dt>
                <dd className="text-right">{eur(totals.insurance)}</dd>
              </>
            )}
            <dt className="font-bold">Total HT {totals.isFixed && "forfait"}</dt>
            <dd className="text-right font-bold">{eur(totals.totalHT)}</dd>
            <dt>TVA {draft.vat_pct} %</dt>
            <dd className="text-right">{eur(totals.vat)}</dd>
            <dt className="font-display text-lg uppercase">Total TTC</dt>
            <dd className="text-right font-display text-lg">{eur(totals.totalTTC)}</dd>
          </dl>
          {quotes.length > 1 && (
            <button className="self-start text-xs text-black/50 underline hover:text-black" onClick={() => confirm("Supprimer cette option ?") && onDelete(active.id)}>
              Supprimer cette option
            </button>
          )}
        </div>
      </Card>
    </div>
  );
}
