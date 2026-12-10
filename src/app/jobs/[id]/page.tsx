"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useState } from "react";
import { LinesTab } from "@/components/job/LinesTab";
import { QuoteTab } from "@/components/job/QuoteTab";
import { Badge, Button, Card, ErrorBox, Field, inputCls } from "@/components/ui";
import { db, humanError } from "@/lib/supabase";
import { JOB_STATUS } from "@/lib/format";
import { useRealtime } from "@/lib/useRealtime";
import { useJobActions } from "@/lib/useJobActions";
import { BenchPicker } from "@/components/BenchPicker";
import { autoShootDays, EMPTY_PERIODS, JobPeriodsFields, shootDays, periodsFromJob, periodsToRow, type Periods } from "@/components/job/JobPeriods";
import type { Job, JobGroup, JobLine, JobStatus, Quote, Reservation } from "@/lib/types";

type Tab = "liste" | "devis" | "documents";

export default function JobPage() {
  const { id } = useParams<{ id: string }>();
  const [job, setJob] = useState<Job | null>(null);
  const [lines, setLines] = useState<JobLine[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [groups, setGroups] = useState<JobGroup[]>([]);
  const [tab, setTab] = useState<Tab>("liste");
  const [error, setError] = useState<string | null>(null);
  const [dates, setDates] = useState<Periods>(EMPTY_PERIODS);
  const [benches, setBenches] = useState<string[]>([]);

  const load = useCallback(async () => {
    const [j, l, r, q, g, b] = await Promise.all([
      db().from("jobs").select("*, projects(name, number, clients(name))").eq("id", id).single(),
      db().from("job_lines").select("*, items(name, daily_rate, serialized, ref, category_id), group:job_groups(name, discount_pct, sort_order, created_at)").eq("job_id", id),
      db().from("reservations").select("*, devices(serial_number, item_id)").eq("job_id", id),
      db().from("quotes").select("*").eq("job_id", id).order("created_at"),
      db().from("job_groups").select("*").eq("job_id", id).order("sort_order").order("created_at"),
      db().from("job_benches").select("bench_id").eq("job_id", id),
    ]);
    setBenches(((b.data ?? []) as { bench_id: string }[]).map((x) => x.bench_id));
    setGroups((g.data ?? []) as JobGroup[]);
    const jj = j.data as Job;
    setJob(jj);
    if (jj) setDates(periodsFromJob(jj));
    setLines((l.data ?? []) as JobLine[]);
    setReservations((r.data ?? []) as Reservation[]);
    setQuotes((q.data ?? []) as Quote[]);
  }, [id]);

  useRealtime(["jobs", "job_lines", "reservations", "job_groups", "job_benches"], load, id);
  const actions = useJobActions(id, load, setError);

  const run = async (p: PromiseLike<{ error: { message?: string; code?: string } | null }>) => {
    setError(null);
    const { error } = await p;
    if (error) setError(humanError(error));
    await load();
    return !error;
  };

  if (!job) return <div className="text-sm text-black/50">Loading…</div>;

  async function saveDates(): Promise<boolean> {
    const { row, error: perr } = periodsToRow(dates);
    if (perr) {
      setError(perr);
      return false;
    }
    if (await run(db().from("jobs").update(row).eq("id", id))) {
      // le devis suit le nombre de jours de tournage
      const days = row.shoot_days ?? autoShootDays(dates.shootStart, dates.shootEnd);
      await run(db().from("quotes").update({ billable_days: days }).eq("job_id", id));
      return true;
    }
    return false;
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

  const datesDirty = JSON.stringify(dates) !== JSON.stringify(periodsFromJob(job));

  return (
    <div>
      <div className="mb-2 text-xs font-bold uppercase tracking-wide text-black/50">
        <Link href="/projects" className="hover:underline">
          Projects
        </Link>{" "}
        /{" "}
        <Link href={`/projects/${job.project_id}`} className="hover:underline">
          {job.projects?.number} {job.projects?.name}
        </Link>{" "}
        / {job.number}
      </div>

      <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <input
            key={job.name}
            className="w-full rounded-lg border-2 border-transparent bg-transparent px-1 font-display text-3xl uppercase leading-none tracking-wide outline-none hover:border-black/20 focus:border-black focus:bg-white"
            defaultValue={job.name}
            size={Math.max(job.name.length, 8)}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            onBlur={(e) => {
              const v = e.target.value.trim();
              if (v && v !== job.name) void run(db().from("jobs").update({ name: v }).eq("id", id));
              else e.target.value = job.name;
            }}
          />
          <div className="mt-1 px-1 text-sm text-black/60">{job.projects?.clients?.name}</div>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <Field label="Status">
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
          <JobPeriodsFields value={dates} onChange={setDates}>
            <BenchPicker
              testsStart={periodsToRow(dates).row.tests_start ?? null}
              testsEnd={periodsToRow(dates).row.tests_end ?? null}
              jobId={job.id}
              value={benches}
              onToggle={async (b, on) => {
                // dates modifiées pas encore appliquées : on les enregistre d'abord
                if (datesDirty && !(await saveDates())) return;
                await run(on ? db().from("job_benches").insert({ job_id: job.id, bench_id: b }) : db().from("job_benches").delete().eq("job_id", job.id).eq("bench_id", b));
              }}
            />
            {datesDirty && (
              <Button variant="solid" onClick={() => void saveDates()} className="!py-0.5 !text-xs">
                Apply
              </Button>
            )}
          </JobPeriodsFields>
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
        <LinesTab job={job} lines={lines} groups={groups} reservations={reservations} actions={actions} />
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
              : { billable_days: shootDays(job) };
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
