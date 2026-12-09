"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useState } from "react";
import { LinesTab } from "@/components/job/LinesTab";
import { QuoteTab } from "@/components/job/QuoteTab";
import { Badge, Button, Card, ErrorBox, Field, inputCls } from "@/components/ui";
import { db, humanError } from "@/lib/supabase";
import { daysBetween, fromLocalInput, JOB_STATUS, toLocalInput } from "@/lib/format";
import { useRealtime } from "@/lib/useRealtime";
import type { Job, JobLine, JobStatus, Quote, Reservation } from "@/lib/types";

type Tab = "liste" | "devis" | "documents";

export default function JobPage() {
  const { id } = useParams<{ id: string }>();
  const [job, setJob] = useState<Job | null>(null);
  const [lines, setLines] = useState<JobLine[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [tab, setTab] = useState<Tab>("liste");
  const [error, setError] = useState<string | null>(null);
  const [dates, setDates] = useState({ start: "", end: "" });

  const load = useCallback(async () => {
    const [j, l, r, q] = await Promise.all([
      db().from("jobs").select("*, projects(name, number, clients(name))").eq("id", id).single(),
      db().from("job_lines").select("*, items(name, daily_rate, serialized, ref, category_id)").eq("job_id", id),
      db().from("reservations").select("*, devices(serial_number, item_id)").eq("job_id", id),
      db().from("quotes").select("*").eq("job_id", id).order("created_at"),
    ]);
    const jj = j.data as Job;
    setJob(jj);
    if (jj) setDates({ start: toLocalInput(jj.starts_at), end: toLocalInput(jj.ends_at) });
    setLines((l.data ?? []) as JobLine[]);
    setReservations((r.data ?? []) as Reservation[]);
    setQuotes((q.data ?? []) as Quote[]);
  }, [id]);

  useRealtime(["jobs", "job_lines", "reservations"], load, id);

  const run = async (p: PromiseLike<{ error: { message?: string; code?: string } | null }>) => {
    setError(null);
    const { error } = await p;
    if (error) setError(humanError(error));
    await load();
    return !error;
  };

  if (!job) return <div className="text-sm text-black/50">Chargement…</div>;

  async function saveDates() {
    if (!dates.start || !dates.end || dates.end <= dates.start) return setError("Dates invalides.");
    await run(db().from("jobs").update({ starts_at: fromLocalInput(dates.start), ends_at: fromLocalInput(dates.end) }).eq("id", id));
    
  }

  async function setStatus(status: JobStatus) {
    if (status === "out") {
      await run(db().from("reservations").update({ state: "out", out_at: new Date().toISOString() }).eq("job_id", id).eq("state", "reserved"));
    }
    if (status === "returned") {
      await run(db().from("reservations").update({ state: "returned", returned_at: new Date().toISOString() }).eq("job_id", id).eq("state", "out"));
    }
    await run(db().from("jobs").update({ status }).eq("id", id));
  }

  const datesDirty = dates.start !== toLocalInput(job.starts_at) || dates.end !== toLocalInput(job.ends_at);

  return (
    <div>
      <div className="mb-2 text-xs font-bold uppercase tracking-wide text-black/50">
        <Link href="/projects" className="hover:underline">
          Projets
        </Link>{" "}
        /{" "}
        <Link href={`/projects/${job.project_id}`} className="hover:underline">
          {job.projects?.number} {job.projects?.name}
        </Link>{" "}
        / {job.number}
      </div>

      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl uppercase leading-none tracking-wide">{job.name}</h1>
          <div className="mt-1 text-sm text-black/60">{job.projects?.clients?.name}</div>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Début">
            <input className={inputCls} type="datetime-local" value={dates.start} onChange={(e) => setDates({ ...dates, start: e.target.value })} />
          </Field>
          <Field label="Fin">
            <input className={inputCls} type="datetime-local" value={dates.end} onChange={(e) => setDates({ ...dates, end: e.target.value })} />
          </Field>
          {datesDirty && (
            <Button variant="solid" onClick={saveDates}>
              Appliquer
            </Button>
          )}
          <Field label="Statut">
            <select
              className={inputCls}
              style={{ backgroundColor: JOB_STATUS[job.status].color }}
              value={job.status}
              onChange={(e) => setStatus(e.target.value as JobStatus)}
            >
              {(Object.keys(JOB_STATUS) as JobStatus[]).map((s) => (
                <option key={s} value={s}>
                  {JOB_STATUS[s].label}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>

      <ErrorBox error={error} />

      <div className="my-4 flex gap-2">
        {(["liste", "devis", "documents"] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-lg border-[2.5px] border-black px-4 py-1 font-display text-base uppercase tracking-wide ${
              tab === t ? "bg-black text-white shadow-comic-sm" : "bg-white hover:bg-black/5"
            }`}
          >
            {t === "liste" ? `Liste (${lines.filter((l) => !l.parent_line_id).length})` : t === "devis" ? `Devis (${quotes.length})` : "Documents"}
          </button>
        ))}
      </div>

      {tab === "liste" && (
        <LinesTab
          job={job}
          lines={lines}
          reservations={reservations}
          onAdd={async (itemId, qty, group, withAcc) => {
            setError(null);
            const { data, error } = await db().rpc("add_item_to_job", {
              p_job: id,
              p_item: itemId,
              p_qty: qty,
              p_group: group,
              p_with_accessories: withAcc,
            });
            if (error) setError(humanError(error));
            await load();
            return (data as string) ?? null;
          }}
          onUpdateLine={(lid, patch) => run(db().from("job_lines").update(patch).eq("id", lid))}
          onDeleteLine={(lid) => run(db().from("job_lines").delete().eq("id", lid))}
          onReserve={async (lineId, itemId, deviceId, group, withAcc) => {
            setError(null);
            let lid = lineId;
            if (!lid) {
              const { data, error } = await db().rpc("add_item_to_job", { p_job: id, p_item: itemId, p_qty: 1, p_group: group, p_with_accessories: withAcc });
              if (error) {
                setError(humanError(error));
                return null;
              }
              lid = data as string;
            }
            const { error } = await db().from("reservations").insert({ job_id: id, job_line_id: lid, device_id: deviceId });
            if (error) setError(humanError(error));
            else {
              // un n° de plus que la quantité prévue → la quantité suit
              const [{ count }, { data: line }] = await Promise.all([
                db().from("reservations").select("id", { count: "exact", head: true }).eq("job_line_id", lid).neq("state", "cancelled"),
                db().from("job_lines").select("quantity").eq("id", lid).single(),
              ]);
              if (count && line && count > line.quantity) await db().from("job_lines").update({ quantity: count }).eq("id", lid);
            }
            await load();
            return lid;
          }}
          onRelease={(rid) => run(db().from("reservations").delete().eq("id", rid))}
        />
      )}

      {tab === "devis" && (
        <QuoteTab
          lines={lines}
          quotes={quotes}
          onCreate={(from) => {
            const label = `Option ${String.fromCharCode(65 + quotes.length)}`;
            const base = from
              ? {
                  billable_days: from.billable_days,
                  show_unit_price: from.show_unit_price,
                  show_accessories: from.show_accessories,
                  insurance_pct: from.insurance_pct,
                  discount_pct: from.discount_pct,
                  fixed_total: from.fixed_total,
                  vat_pct: from.vat_pct,
                  notes: from.notes,
                }
              : { billable_days: daysBetween(job.starts_at, job.ends_at) };
            run(db().from("quotes").insert({ ...base, job_id: id, label }));
          }}
          onUpdate={(qid, patch) => run(db().from("quotes").update(patch).eq("id", qid))}
          onDelete={(qid) => run(db().from("quotes").delete().eq("id", qid))}
          onUpdateLine={(lid, patch) => run(db().from("job_lines").update(patch).eq("id", lid))}
        />
      )}

      {tab === "documents" && (
        <Card title="Documents">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <DocLink href={`/print/liste/${id}`} title="Liste matériel" desc="Sans prix" />
            <DocLink href={`/print/bl/${id}`} title="Bon de livraison" desc="Avec associés" />
            <DocLink href={`/print/bl-simple/${id}`} title="Bon de livraison" desc="Sans associés" />
          </div>
          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            {quotes.map((q) => (
              <a key={q.id} href={`/print/devis/${q.id}`} target="_blank" rel="noreferrer">
                <Badge color="#dfd8fd">Devis {q.label}</Badge>
              </a>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

function DocLink({ href, title, desc }: { href: string; title: string; desc: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="rounded-xl border-[2.5px] border-black p-4 transition hover:-translate-y-0.5 hover:shadow-comic">
      <div className="font-display text-lg uppercase">{title}</div>
      <div className="text-xs text-black/60">{desc}</div>
    </a>
  );
}
