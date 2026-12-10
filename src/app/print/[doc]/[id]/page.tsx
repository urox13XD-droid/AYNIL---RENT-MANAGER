"use client";

import Image from "next/image";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { COMPANY_NAME, db } from "@/lib/supabase";
import { computeQuote, groupName, groupStarts, lineName, orderLines } from "@/lib/pricing";
import { useCategoryRank } from "@/lib/useCatalog";
import { eur, fmtDate, fmtDateTime } from "@/lib/format";
import type { Job, JobLine, Quote, Reservation } from "@/lib/types";

type Doc = "devis" | "liste" | "bl" | "bl-simple";
type FullJob = Job & { projects: { name: string; number: string; clients: { name: string; address: string | null; contact: string | null } | null } | null };

const TITLES: Record<Doc, string> = { devis: "Devis", liste: "Liste matériel", bl: "Bon de livraison", "bl-simple": "Bon de livraison" };

export default function PrintPage() {
  const { doc, id } = useParams<{ doc: Doc; id: string }>();
  const [job, setJob] = useState<FullJob | null>(null);
  const [lines, setLines] = useState<JobLine[]>([]);
  const [res, setRes] = useState<Reservation[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const rank = useCategoryRank();

  useEffect(() => {
    (async () => {
      let jobId = id;
      if (doc === "devis") {
        const { data } = await db().from("quotes").select("*").eq("id", id).single();
        setQuote(data as Quote);
        jobId = (data as Quote).job_id;
      }
      const [j, l, r] = await Promise.all([
        db().from("jobs").select("*, projects(name, number, clients(name, address, contact))").eq("id", jobId).single(),
        db().from("job_lines").select("*, items(name, daily_rate, serialized, ref, category_id), group:job_groups(name, discount_pct, sort_order, created_at)").eq("job_id", jobId),
        db().from("reservations").select("*, devices(serial_number, item_id)").eq("job_id", jobId).neq("state", "cancelled"),
      ]);
      setJob(j.data as FullJob);
      setLines((l.data ?? []) as JobLine[]);
      setRes((r.data ?? []) as Reservation[]);
    })();
  }, [doc, id]);

  if (!job) return <div className="p-8 text-sm">Chargement…</div>;
  const ordered = orderLines(lines, rank);

  const showAccessories = doc === "devis" ? quote?.show_accessories : doc !== "bl-simple";
  const visible = ordered.filter((l) => showAccessories || !l.parent_line_id);
  const serials = (l: JobLine) =>
    res
      .filter((r) => r.job_line_id === l.id)
      .map((r) => r.devices?.serial_number)
      .join(", ");
  const totals = doc === "devis" && quote ? computeQuote(ordered, quote) : null;
  const priced = totals ? new Map(totals.lines.map((l) => [l.id, l])) : null;

  const starts = groupStarts(visible);

  return (
    <div className="mx-auto w-full max-w-[210mm] bg-white p-8 text-[12px] print:p-0">
      <div className="no-print mb-6 flex gap-2">
        <button onClick={() => window.print()} className="rounded-lg border-[2.5px] border-black bg-black px-3 py-1.5 text-xs font-bold uppercase text-white">
          Imprimer / Enregistrer en PDF
        </button>
      </div>

      <header className="flex items-start justify-between border-b-[3px] border-black pb-4">
        <div>
          <Image src="/aynil-logo.jpg" alt={COMPANY_NAME} width={960} height={169} className="h-10 w-auto rounded border-2 border-black" />
          <div className="mt-2 font-bold">{COMPANY_NAME}</div>
        </div>
        <div className="text-right">
          <div className="font-display text-3xl uppercase">{TITLES[doc]}</div>
          {quote && <div className="font-bold">{quote.label}</div>}
          <div>N° {job.number}</div>
          <div>Édité le {fmtDate(new Date().toISOString())}</div>
        </div>
      </header>

      <section className="mt-4 grid grid-cols-2 gap-6">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-widest text-black/50">Client</div>
          <div className="font-bold">{job.projects?.clients?.name}</div>
          {job.projects?.clients?.contact && <div>{job.projects.clients.contact}</div>}
          {job.projects?.clients?.address && <div className="whitespace-pre-line">{job.projects.clients.address}</div>}
        </div>
        <div>
          <div className="text-[10px] font-bold uppercase tracking-widest text-black/50">Production</div>
          <div className="font-bold">
            {job.projects?.name} — {job.name}
          </div>
          <div>
            Du {fmtDateTime(job.starts_at)} au {fmtDateTime(job.ends_at)}
          </div>
          {quote && <div>Jours facturés : {quote.billable_days}</div>}
        </div>
      </section>

      <table className="mt-6 w-full border-collapse">
        <thead>
          <tr className="border-b-2 border-black text-left text-[10px] uppercase tracking-wider">
            <th className="w-10 py-1">Qté</th>
            <th className="py-1">Désignation</th>
            {doc !== "devis" && <th className="py-1">N° de série</th>}
            {doc === "devis" && quote?.show_unit_price && <th className="w-24 py-1 text-right">P.U./jour</th>}
            {doc === "devis" && <th className="w-24 py-1 text-right">Total HT</th>}
            {doc.startsWith("bl") && <th className="w-14 py-1 text-center">Départ</th>}
            {doc.startsWith("bl") && <th className="w-14 py-1 text-center">Retour</th>}
          </tr>
        </thead>
        <tbody>
          {visible.map((l) => {
            const header = starts.has(l.id);
            const p = priced?.get(l.id);
            return [
              header ? (
                <tr key={`g-${l.id}`}>
                  <td colSpan={6} className="pt-3 font-display text-sm uppercase">
                    {groupName(l)}
                  </td>
                </tr>
              ) : null,
              <tr key={l.id} className={`border-b border-black/10 ${l.parent_line_id ? "text-[10.5px] font-normal" : "text-[13px] font-bold"}`}>
                <td className="py-0.5">{l.quantity}</td>
                <td className={`py-0.5 ${l.parent_line_id ? "pl-4" : ""}`}>{lineName(l)}</td>
                {doc !== "devis" && <td className="py-0.5 font-normal">{serials(l)}</td>}
                {doc === "devis" && quote?.show_unit_price && <td className="py-0.5 text-right">{p && !l.is_free ? eur(p.unit) : ""}</td>}
                {doc === "devis" && <td className="py-0.5 text-right">{p ? (l.is_free ? "inclus" : eur(p.total)) : ""}</td>}
                {doc.startsWith("bl") && <td className="py-0.5 text-center">☐</td>}
                {doc.startsWith("bl") && <td className="py-0.5 text-center">☐</td>}
              </tr>,
            ];
          })}
        </tbody>
      </table>

      {totals && quote && (
        <div className="mt-6 ml-auto w-72">
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5">
            {!totals.isFixed && (
              <>
                <dt>Sous-total HT</dt>
                <dd className="text-right">{eur(totals.subtotal)}</dd>
                {totals.discount > 0 && (
                  <>
                    <dt>Remise {quote.discount_pct} %</dt>
                    <dd className="text-right">− {eur(totals.discount)}</dd>
                  </>
                )}
                {totals.insurance > 0 && (
                  <>
                    <dt>Assurance {quote.insurance_pct} %</dt>
                    <dd className="text-right">{eur(totals.insurance)}</dd>
                  </>
                )}
              </>
            )}
            <dt className="border-t-2 border-black pt-1 font-bold">Total HT {totals.isFixed && "forfait"}</dt>
            <dd className="border-t-2 border-black pt-1 text-right font-bold">{eur(totals.totalHT)}</dd>
            <dt>TVA {quote.vat_pct} %</dt>
            <dd className="text-right">{eur(totals.vat)}</dd>
            <dt className="font-display text-lg uppercase">Total TTC</dt>
            <dd className="text-right font-display text-lg">{eur(totals.totalTTC)}</dd>
          </dl>
          {quote.notes && <p className="mt-4 whitespace-pre-line text-[11px]">{quote.notes}</p>}
        </div>
      )}

      {doc.startsWith("bl") && (
        <div className="mt-10 flex justify-end text-[11px]">
          <div className="h-24 w-1/2 rounded border-2 border-black p-2">
            Signature départ
            <div className="mt-1 text-black/60">Nom :</div>
            <div className="text-black/60">Date :</div>
          </div>
        </div>
      )}
    </div>
  );
}
