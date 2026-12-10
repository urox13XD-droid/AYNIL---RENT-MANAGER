"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Badge, PageTitle } from "@/components/ui";
import { db } from "@/lib/supabase";
import { fmtDate, JOB_STATUS } from "@/lib/format";
import { useRealtime } from "@/lib/useRealtime";
import type { Job } from "@/lib/types";

const JOB_SELECT = "*, projects(name, number, clients(name))";
const ACTIVE = ["option", "confirmed", "out"];

type Row = { key: string; title: string; jobs: Job[]; from: (j: Job) => string | null | undefined; to?: (j: Job) => string | null | undefined };

export default function Dashboard() {
  const [data, setData] = useState<{ tests: Job[]; departures: Job[]; shooting: Job[]; returns: Job[] }>({ tests: [], departures: [], shooting: [], returns: [] });

  const load = useCallback(async () => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    const in7 = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7).toISOString();
    const [t, d, s, r] = await Promise.all([
      // essais en cours ou dans les 7 jours
      db().from("jobs").select(JOB_SELECT).in("status", ACTIVE).lt("tests_start", in7).gte("tests_end", start).order("tests_start"),
      db().from("jobs").select(JOB_SELECT).in("status", ACTIVE).gte("starts_at", start).lt("starts_at", in7).order("starts_at"),
      // tournage en cours ou dans les 7 jours
      db().from("jobs").select(JOB_SELECT).in("status", ACTIVE).lt("shoot_start", in7).gte("shoot_end", start).order("shoot_start"),
      db().from("jobs").select(JOB_SELECT).in("status", ACTIVE).gte("ends_at", start).lt("ends_at", in7).order("ends_at"),
    ]);
    setData({ tests: (t.data ?? []) as Job[], departures: (d.data ?? []) as Job[], shooting: (s.data ?? []) as Job[], returns: (r.data ?? []) as Job[] });
  }, []);

  useRealtime(["jobs"], load);

  const rows: Row[] = [
    { key: "tests", title: "Test camera", jobs: data.tests, from: (j) => j.tests_start, to: (j) => j.tests_end },
    { key: "dep", title: "Departure", jobs: data.departures, from: (j) => j.starts_at },
    { key: "shoot", title: "Shooting", jobs: data.shooting, from: (j) => j.shoot_start, to: (j) => j.shoot_end },
    { key: "ret", title: "Return", jobs: data.returns, from: (j) => j.return_at ?? j.ends_at },
  ];

  return (
    <div>
      <PageTitle sub="Next 7 days">Home</PageTitle>
      <div className="flex flex-col gap-4">
        {rows.map((row) => (
          <section key={row.key} className="rounded-xl border-[2.5px] border-black bg-white shadow-comic">
            <header className="flex items-baseline gap-2 border-b-2 border-black px-4 py-2">
              <h2 className="font-display text-2xl uppercase tracking-wide">{row.title}</h2>
              <span className="text-sm font-bold text-black/40">{row.jobs.length}</span>
            </header>
            {row.jobs.length === 0 ? (
              <div className="px-4 py-3 text-sm text-black/30">—</div>
            ) : (
              <ul className="divide-y divide-black/10">
                {row.jobs.map((j) => (
                  <li key={j.id}>
                    <Link href={`/jobs/${j.id}`} className="grid grid-cols-[110px_1fr_auto_auto] items-center gap-4 px-4 py-2 hover:bg-[#e9f1fc]">
                      <span className="text-xs font-bold text-black/50">{j.number}</span>
                      <span className="truncate font-semibold">
                        {j.projects?.name} — {j.name}
                        <span className="ml-2 font-normal text-black/40">{j.projects?.clients?.name}</span>
                      </span>
                      <span className="whitespace-nowrap text-sm">
                        {fmtDate(row.from(j))}
                        {row.to && ` → ${fmtDate(row.to(j))}`}
                      </span>
                      <Badge color={JOB_STATUS[j.status].color}>{JOB_STATUS[j.status].label}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
