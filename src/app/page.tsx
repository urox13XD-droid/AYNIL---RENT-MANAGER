"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Badge, Card, Empty, PageTitle } from "@/components/ui";
import { db } from "@/lib/supabase";
import { fmtDateTime, JOB_STATUS } from "@/lib/format";
import { useRealtime } from "@/lib/useRealtime";
import type { Job } from "@/lib/types";

const JOB_SELECT = "*, projects(name, number, clients(name))";

export default function Dashboard() {
  const [departures, setDepartures] = useState<Job[]>([]);
  const [returns, setReturns] = useState<Job[]>([]);
  const [outNow, setOutNow] = useState<Job[]>([]);

  const load = useCallback(async () => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    const in7 = new Date(now.getTime() + 7 * 86_400_000).toISOString();
    const active = ["option", "confirmed", "out"];
    const [d, r, o] = await Promise.all([
      db().from("jobs").select(JOB_SELECT).in("status", ["option", "confirmed"]).gte("starts_at", start).lt("starts_at", in7).order("starts_at"),
      db().from("jobs").select(JOB_SELECT).in("status", active).gte("ends_at", start).lt("ends_at", in7).order("ends_at"),
      db().from("jobs").select(JOB_SELECT).eq("status", "out").order("ends_at"),
    ]);
    setDepartures((d.data ?? []) as Job[]);
    setReturns((r.data ?? []) as Job[]);
    setOutNow((o.data ?? []) as Job[]);
  }, []);

  useRealtime(["jobs"], load);

  return (
    <div>
      <PageTitle sub="Les 7 prochains jours">Accueil</PageTitle>
      <div className="grid gap-5 lg:grid-cols-3">
        <JobList title="Départs" jobs={departures} dateField="starts_at" />
        <JobList title="Retours" jobs={returns} dateField="ends_at" />
        <JobList title="Dehors en ce moment" jobs={outNow} dateField="ends_at" />
      </div>
    </div>
  );
}

function JobList({ title, jobs, dateField }: { title: string; jobs: Job[]; dateField: "starts_at" | "ends_at" }) {
  return (
    <Card title={`${title} (${jobs.length})`}>
      {jobs.length === 0 ? (
        <Empty>Rien</Empty>
      ) : (
        <ul className="flex flex-col gap-2">
          {jobs.map((j) => (
            <li key={j.id}>
              <Link href={`/jobs/${j.id}`} className="block rounded-lg border-2 border-black px-3 py-2 transition hover:shadow-comic-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-black/50">{j.number}</span>
                  <Badge color={JOB_STATUS[j.status].color}>{JOB_STATUS[j.status].label}</Badge>
                </div>
                <div className="font-semibold">
                  {j.projects?.name} — {j.name}
                </div>
                <div className="text-xs text-black/60">{fmtDateTime(j[dateField])}</div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
