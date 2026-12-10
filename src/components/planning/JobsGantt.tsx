"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Empty } from "@/components/ui";
import { db } from "@/lib/supabase";
import { JOB_STATUS } from "@/lib/format";
import { useRealtime } from "@/lib/useRealtime";
import { useSites } from "@/lib/useSites";
import type { Job } from "@/lib/types";

const DAY = 86_400_000;
type Row = Job & { projects: { name: string; number: string; clients: { name: string } | null } | null };

/** une ligne par job sur la période : essais (hachuré), tournage (couleur du statut), jusqu'au retour (clair) */
export function JobsGantt({ from, span, q }: { from: Date; span: number; q: string }) {
  const { siteId } = useSites();
  const [jobs, setJobs] = useState<Row[]>([]);
  const [now] = useState(() => Date.now());
  const fromMs = from.getTime();
  const to = new Date(fromMs + span * DAY);

  const load = useCallback(async () => {
    if (!siteId) return;
    const { data } = await db()
      .from("jobs")
      .select("*, projects(name, number, clients(name))")
      .eq("site_id", siteId)
      .not("status", "in", "(cancelled,draft)")
      .lt("starts_at", new Date(fromMs + span * DAY).toISOString())
      .gt("ends_at", new Date(fromMs).toISOString())
      .order("starts_at");
    setJobs((data ?? []) as Row[]);
  }, [siteId, fromMs, span]);
  useRealtime(["jobs"], load, "gantt");

  const term = q.trim().toLowerCase();
  const rows = term
    ? jobs.filter((j) => `${j.number} ${j.name} ${j.projects?.name} ${j.projects?.clients?.name}`.toLowerCase().includes(term))
    : jobs;

  const days = Array.from({ length: span }, (_, i) => new Date(from.getTime() + i * DAY));
  const pct = (iso: string) => Math.min(100, Math.max(0, ((new Date(iso).getTime() - from.getTime()) / (to.getTime() - from.getTime())) * 100));
  const seg = (a: string | null | undefined, b: string | null | undefined) => (a && b ? { left: pct(a), width: Math.max(pct(b) - pct(a), 0) } : null);
  const gridCols = { gridTemplateColumns: `repeat(${span}, minmax(0, 1fr))` };
  const todayPct = now >= from.getTime() && now < to.getTime() ? pct(new Date(now).toISOString()) : null;

  if (!rows.length) return <Empty>Aucun job</Empty>;

  return (
    <div className="overflow-x-auto rounded-xl border-[2.5px] border-black shadow-comic">
      <div className="min-w-[900px]">
        <div className="sticky top-0 z-10 flex border-b-2 border-black bg-white">
          <div className="w-72 shrink-0 border-r-2 border-black" />
          <div className="grid flex-1" style={gridCols}>
            {days.map((d) => {
              const we = d.getDay() === 0 || d.getDay() === 6;
              const today = new Date().toDateString() === d.toDateString();
              return (
                <div key={d.getTime()} className={`border-r border-black/10 px-1 py-1 text-center text-[10px] font-bold ${we ? "bg-black/5" : ""} ${today ? "bg-black text-white" : ""}`}>
                  {d.toLocaleDateString("fr-FR", { weekday: "short" })}
                  <br />
                  {d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })}
                </div>
              );
            })}
          </div>
        </div>
        {rows.map((j) => {
          const color = JOB_STATUS[j.status].color;
          const whole = seg(j.starts_at, j.ends_at);
          const tests = seg(j.tests_start, j.tests_end);
          const shoot = seg(j.shoot_start ?? j.starts_at, j.shoot_end ?? j.ends_at);
          return (
            <div key={j.id} className="flex border-b border-black/10">
              <Link href={`/jobs/${j.id}`} className="w-72 shrink-0 truncate border-r-2 border-black px-2 py-1 text-xs hover:underline" title={`${j.projects?.name} — ${j.name}`}>
                <span className="font-bold">{j.projects?.name}</span> — {j.name}
                <span className="ml-1 text-black/40">{j.projects?.clients?.name}</span>
              </Link>
              <div className="relative h-8 flex-1">
                <div className="absolute inset-0 grid" style={gridCols}>
                  {days.map((d) => (
                    <div key={d.getTime()} className={`border-r border-black/5 ${d.getDay() === 0 || d.getDay() === 6 ? "bg-black/[0.03]" : ""}`} />
                  ))}
                </div>
                {todayPct !== null && <div className="absolute bottom-0 top-0 w-0.5 bg-black" style={{ left: `${todayPct}%` }} />}
                {/* période bloquée (jusqu'au retour) */}
                {whole && (
                  <Link
                    href={`/jobs/${j.id}`}
                    className="absolute top-1 bottom-1 overflow-hidden rounded border-[1.5px] border-black"
                    style={{ left: `${whole.left}%`, width: `${Math.max(whole.width, 0.8)}%`, backgroundColor: `${color}66` }}
                  >
                    {/* essais */}
                    {tests && whole.width > 0 && (
                      <span
                        className="absolute top-0 bottom-0"
                        style={{
                          left: `${((tests.left - whole.left) / whole.width) * 100}%`,
                          width: `${(tests.width / whole.width) * 100}%`,
                          background: `repeating-linear-gradient(45deg, ${color}, ${color} 4px, #ffffff 4px, #ffffff 8px)`,
                        }}
                      />
                    )}
                    {/* tournage */}
                    {shoot && whole.width > 0 && (
                      <span
                        className="absolute top-0 bottom-0"
                        style={{ left: `${((shoot.left - whole.left) / whole.width) * 100}%`, width: `${(shoot.width / whole.width) * 100}%`, backgroundColor: color }}
                      />
                    )}
                    <span className="relative z-10 block truncate px-1 text-[10px] font-bold leading-[22px]">
                      {j.number} · {j.name}
                    </span>
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
