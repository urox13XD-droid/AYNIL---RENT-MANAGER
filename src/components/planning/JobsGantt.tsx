"use client";

import Link from "next/link";
import { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Empty } from "@/components/ui";
import { db } from "@/lib/supabase";
import { JOB_STATUS } from "@/lib/format";
import { useRealtime } from "@/lib/useRealtime";
import { useSites } from "@/lib/useSites";
import type { Job } from "@/lib/types";

const DAY = 86_400_000;
const COL = 38; // largeur d'un jour (px)
const LABEL = 280; // colonne des noms (px)
const BEFORE = 60; // jours avant la date de référence
const AFTER = 180; // jours après

type Row = Job & { projects: { name: string; number: string; clients: { name: string } | null } | null };
type BenchRow = { id: string; name: string };
type Booking = {
  bench_id: string;
  job: { id: string; number: string; name: string; status: Job["status"]; tests_start: string; tests_end: string; projects: { name: string } | null };
};
export type GanttHandle = { scrollDays: (n: number) => void; goTo: (d: Date) => void };

const startOfDay = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/** une ligne par job : essais (hachuré), tournage (couleur du statut), jusqu'au retour (clair). Défilement horizontal. */
export function JobsGantt({ q, view = "jobs", ref }: { q: string; view?: "jobs" | "benches"; ref?: React.Ref<GanttHandle> }) {
  const { siteId } = useSites();
  const [jobs, setJobs] = useState<Row[]>([]);
  const [benches, setBenches] = useState<BenchRow[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [anchor, setAnchor] = useState(() => startOfDay(Date.now()));
  const [now] = useState(() => Date.now());
  const scroller = useRef<HTMLDivElement>(null);
  const pendingScroll = useRef<number | null>(BEFORE - 3);

  const from = anchor - BEFORE * DAY;
  const to = anchor + AFTER * DAY;
  const nDays = BEFORE + AFTER;

  const load = useCallback(async () => {
    if (!siteId) return;
    const { data } = await db()
      .from("jobs")
      .select("*, projects(name, number, clients(name))")
      .eq("site_id", siteId)
      .not("status", "in", "(cancelled,draft)")
      .lt("starts_at", new Date(to).toISOString())
      .gt("ends_at", new Date(from).toISOString())
      .order("starts_at");
    setJobs((data ?? []) as Row[]);
    const [b, k] = await Promise.all([
      db().from("test_benches").select("id, name").order("sort_order").order("name"),
      db()
        .from("job_benches")
        .select("bench_id, job:jobs(id, number, name, status, tests_start, tests_end, projects(name))")
        .eq("active", true)
        .filter("period", "ov", `[${new Date(from).toISOString()},${new Date(to).toISOString()})`),
    ]);
    setBenches((b.data ?? []) as BenchRow[]);
    setBookings((k.data ?? []) as unknown as Booking[]);
  }, [siteId, from, to]);
  useRealtime(["jobs", "test_benches", "job_benches"], load, "gantt");

  // position demandée (au chargement, ou après un saut de date)
  useEffect(() => {
    if (pendingScroll.current !== null && scroller.current) {
      scroller.current.scrollLeft = pendingScroll.current * COL;
      pendingScroll.current = null;
    }
  });

  useImperativeHandle(ref, () => ({
    scrollDays: (n) => scroller.current?.scrollBy({ left: n * COL, behavior: "smooth" }),
    goTo: (d) => {
      const t = startOfDay(d.getTime());
      if (t - 3 * DAY >= from && t + 30 * DAY <= to) {
        scroller.current?.scrollTo({ left: ((t - from) / DAY - 3) * COL, behavior: "smooth" });
      } else {
        pendingScroll.current = BEFORE - 3;
        setAnchor(t);
      }
    },
  }));

  const term = q.trim().toLowerCase();
  const rows = term
    ? jobs.filter((j) => `${j.number} ${j.name} ${j.projects?.name} ${j.projects?.clients?.name}`.toLowerCase().includes(term))
    : jobs;

  const days = Array.from({ length: nDays }, (_, i) => from + i * DAY);
  const x = (iso: string) => Math.min(nDays * COL, Math.max(0, ((new Date(iso).getTime() - from) / DAY) * COL));
  const seg = (a?: string | null, b?: string | null) => (a && b ? { left: x(a), width: Math.max(x(b) - x(a), 0) } : null);
  const todayX = now >= from && now < to ? ((now - from) / DAY) * COL : null;

  // bandeau des mois
  const months: { label: string; left: number; width: number }[] = [];
  days.forEach((d, i) => {
    const dt = new Date(d);
    const label = dt.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
    const last = months[months.length - 1];
    if (last && last.label === label) last.width += COL;
    else months.push({ label, left: i * COL, width: COL });
  });

  return (
    <div ref={scroller} className="overflow-x-auto rounded-xl border-[2.5px] border-black shadow-comic">
      <div className="relative" style={{ width: LABEL + nDays * COL }}>
        {/* en-têtes */}
        <div className="sticky top-0 z-40 flex border-b-2 border-black bg-white">
          <div className="sticky left-0 z-50 shrink-0 border-r-2 border-black bg-white" style={{ width: LABEL }} />
          <div className="relative" style={{ width: nDays * COL }}>
            <div className="relative h-5 border-b border-black/20">
              {months.map((m) => (
                <div key={m.label} className="absolute top-0 truncate border-l border-black/30 px-1 text-[10px] font-bold uppercase" style={{ left: m.left, width: m.width }}>
                  {m.label}
                </div>
              ))}
            </div>
            <div className="flex">
              {days.map((d) => {
                const dt = new Date(d);
                const we = dt.getDay() === 0 || dt.getDay() === 6;
                const today = d === startOfDay(now);
                return (
                  <div
                    key={d}
                    className={`shrink-0 border-r border-black/10 py-0.5 text-center text-[9px] font-bold leading-tight ${we ? "bg-black/5" : ""} ${today ? "bg-black text-white" : ""}`}
                    style={{ width: COL }}
                  >
                    {dt.toLocaleDateString("fr-FR", { weekday: "narrow" })}
                    <br />
                    {dt.getDate()}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {view === "benches" ? (
          benches.length === 0 ? (
            <div className="sticky left-0 p-4" style={{ width: "min(100%, 600px)" }}>
              <Empty>—</Empty>
            </div>
          ) : (
            benches.map((b) => (
              <div key={b.id} className="flex border-b border-black/10">
                <div className="sticky left-0 z-30 shrink-0 truncate border-r-2 border-black bg-white px-2 py-1 text-xs font-bold" style={{ width: LABEL }}>
                  {b.name}
                </div>
                <div className="relative h-8" style={{ width: nDays * COL, backgroundImage: `repeating-linear-gradient(90deg, transparent 0 ${COL - 1}px, rgba(0,0,0,0.05) ${COL - 1}px ${COL}px)` }}>
                  {todayX !== null && <div className="absolute bottom-0 top-0 w-0.5 bg-black" style={{ left: todayX }} />}
                  {bookings
                    .filter((k) => k.bench_id === b.id && k.job)
                    .filter((k) => !term || `${k.job.number} ${k.job.name} ${k.job.projects?.name}`.toLowerCase().includes(term))
                    .map((k) => {
                      const s = seg(k.job.tests_start, k.job.tests_end);
                      if (!s) return null;
                      return (
                        <Link
                          key={k.job.id}
                          href={`/jobs/${k.job.id}`}
                          title={`${k.job.number} · ${k.job.projects?.name} — ${k.job.name}`}
                          className="absolute top-1 bottom-1 truncate rounded border-[1.5px] border-black px-1 text-[10px] font-bold leading-[22px]"
                          style={{ left: s.left, width: Math.max(s.width, 6), backgroundColor: JOB_STATUS[k.job.status].color }}
                        >
                          {k.job.number} · {k.job.projects?.name} — {k.job.name}
                        </Link>
                      );
                    })}
                </div>
              </div>
            ))
          )
        ) : rows.length === 0 ? (
          <div className="sticky left-0 p-4" style={{ width: "min(100%, 600px)" }}>
            <Empty>Aucun job</Empty>
          </div>
        ) : (
          rows.map((j) => {
            const color = JOB_STATUS[j.status].color;
            const whole = seg(j.starts_at, j.ends_at);
            const tests = seg(j.tests_start, j.tests_end);
            const shoot = seg(j.shoot_start ?? j.starts_at, j.shoot_end ?? j.ends_at);
            return (
              <div key={j.id} className="flex border-b border-black/10">
                <Link
                  href={`/jobs/${j.id}`}
                  className="sticky left-0 z-30 shrink-0 truncate border-r-2 border-black bg-white px-2 py-1 text-xs hover:underline"
                  style={{ width: LABEL }}
                  title={`${j.projects?.name} — ${j.name}`}
                >
                  <span className="font-bold">{j.projects?.name}</span> — {j.name}
                  <span className="ml-1 text-black/40">{j.projects?.clients?.name}</span>
                </Link>
                <div className="relative h-8" style={{ width: nDays * COL, backgroundImage: `repeating-linear-gradient(90deg, transparent 0 ${COL - 1}px, rgba(0,0,0,0.05) ${COL - 1}px ${COL}px)` }}>
                  {todayX !== null && <div className="absolute bottom-0 top-0 w-0.5 bg-black" style={{ left: todayX }} />}
                  {whole && (
                    <Link
                      href={`/jobs/${j.id}`}
                      className="absolute top-1 bottom-1 overflow-hidden rounded border-[1.5px] border-black"
                      style={{ left: whole.left, width: Math.max(whole.width, 6), backgroundColor: `${color}66` }}
                    >
                      {tests && (
                        <span
                          className="absolute top-0 bottom-0"
                          style={{
                            left: tests.left - whole.left,
                            width: tests.width,
                            background: `repeating-linear-gradient(45deg, ${color}, ${color} 4px, #ffffff 4px, #ffffff 8px)`,
                          }}
                        />
                      )}
                      {shoot && <span className="absolute top-0 bottom-0" style={{ left: shoot.left - whole.left, width: shoot.width, backgroundColor: color }} />}
                      <span className="relative z-10 block truncate px-1 text-[10px] font-bold leading-[22px]">
                        {j.number} · {j.name}
                      </span>
                    </Link>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
