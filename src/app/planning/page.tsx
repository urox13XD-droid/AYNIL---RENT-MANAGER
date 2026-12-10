"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Empty, inputCls, PageTitle } from "@/components/ui";
import { db } from "@/lib/supabase";
import { DEVICE_STATUS, JOB_STATUS } from "@/lib/format";
import { useRealtime } from "@/lib/useRealtime";
import { useSites } from "@/lib/useSites";
import { JobsGantt } from "@/components/planning/JobsGantt";
import type { DeviceStatus, JobStatus } from "@/lib/types";

type Res = {
  id: string;
  device_id: string;
  period: string;
  state: string;
  jobs: { id: string; number: string; name: string; status: JobStatus; starts_at: string; ends_at: string; projects: { name: string } | null } | null;
};
type Dev = { id: string; serial_number: string; item_id: string; status: DeviceStatus; items: { name: string } | null };

const DAY = 86_400_000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const toDateInput = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export default function PlanningPage() {
  const { siteId } = useSites();
  const [from, setFrom] = useState(() => startOfDay(new Date(Date.now() - 2 * DAY)));
  const [span, setSpan] = useState(14);
  const [view, setView] = useState<"jobs" | "items">("jobs");
  const [q, setQ] = useState("");
  const [term, setTerm] = useState(""); // recherche différée pour ne pas recharger à chaque frappe
  const [res, setRes] = useState<Res[]>([]);
  const [devs, setDevs] = useState<Dev[]>([]);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const to = useMemo(() => new Date(from.getTime() + span * DAY), [from, span]);

  const load = useCallback(async () => {
    if (!siteId) return;
    const range = `[${from.toISOString()},${to.toISOString()})`;
    const { data: r } = await db()
      .from("reservations")
      .select("id, device_id, period, state, jobs(id, number, name, status, starts_at, ends_at, projects(name))")
      .in("state", ["reserved", "out"])
      .overlaps("period", range);
    const reservations = (r ?? []) as unknown as Res[];

    // unités concernées : celles réservées sur la période + celles des articles recherchés
    let itemIds: string[] = [];
    if (term.length >= 2) {
      const { data } = await db().from("items").select("id").ilike("name", `%${term}%`).eq("serialized", true).limit(30);
      itemIds = (data ?? []).map((x) => x.id);
    }
    const devIds = Array.from(new Set(reservations.map((x) => x.device_id)));
    const { data: d1 } = devIds.length
      ? await db().from("devices").select("id, serial_number, item_id, status, items(name)").in("id", devIds)
      : { data: [] };
    const itemsOfRes = Array.from(new Set(((d1 ?? []) as unknown as Dev[]).map((d) => d.item_id)));
    const allItems = Array.from(new Set([...itemsOfRes, ...itemIds]));
    const { data: d2 } = allItems.length
      ? await db()
          .from("devices")
          .select("id, serial_number, item_id, status, items(name)")
          .in("item_id", allItems)
          .eq("site_id", siteId)
          .not("status", "in", "(sold,lost)")
      : { data: [] };
    setRes(reservations);
    setDevs(((d2 ?? []) as unknown as Dev[]).sort((a, b) => (a.items?.name ?? "").localeCompare(b.items?.name ?? "") || a.serial_number.localeCompare(b.serial_number)));
  }, [from, to, term, siteId]);

  useRealtime(["reservations", "jobs", "devices"], load);

  const days = Array.from({ length: span }, (_, i) => new Date(from.getTime() + i * DAY));
  const pct = (t: number) => Math.min(100, Math.max(0, ((t - from.getTime()) / (to.getTime() - from.getTime())) * 100));

  const byItem = useMemo(() => {
    const m = new Map<string, { name: string; devices: Dev[] }>();
    for (const d of devs) {
      if (!m.has(d.item_id)) m.set(d.item_id, { name: d.items?.name ?? "", devices: [] });
      m.get(d.item_id)!.devices.push(d);
    }
    return Array.from(m.entries());
  }, [devs]);

  // disponibilité par jour pour un article = unités OK − unités réservées ce jour-là
  const freeOnDay = (devices: Dev[], day: Date) => {
    const s = day.getTime();
    const e = s + DAY;
    const ok = devices.filter((d) => d.status === "ok");
    const busy = ok.filter((d) =>
      res.some((r) => r.device_id === d.id && r.jobs && new Date(r.jobs.starts_at).getTime() < e && new Date(r.jobs.ends_at).getTime() > s),
    ).length;
    return ok.length - busy;
  };

  const gridCols = { gridTemplateColumns: `repeat(${span}, minmax(0, 1fr))` };

  return (
    <div>
      <PageTitle>Planning</PageTitle>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="mr-2 flex overflow-hidden rounded-lg border-2 border-black text-xs font-bold uppercase">
          {(["jobs", "items"] as const).map((v) => (
            <button key={v} onClick={() => setView(v)} className={`px-3 py-1.5 ${view === v ? "bg-black text-white" : "bg-white hover:bg-black/5"}`}>
              {v === "jobs" ? "Jobs" : "Items"}
            </button>
          ))}
        </div>
        <button className="rounded-lg border-2 border-black px-2 py-1 font-bold" onClick={() => setFrom(new Date(from.getTime() - 7 * DAY))}>
          ◀
        </button>
        <input type="date" className={`${inputCls} w-auto`} value={toDateInput(from)} onChange={(e) => e.target.value && setFrom(startOfDay(new Date(e.target.value)))} />
        <button className="rounded-lg border-2 border-black px-2 py-1 font-bold" onClick={() => setFrom(new Date(from.getTime() + 7 * DAY))}>
          ▶
        </button>
        <button className="rounded-lg border-2 border-black px-2 py-1 text-xs font-bold uppercase" onClick={() => setFrom(startOfDay(new Date(Date.now() - 2 * DAY)))}>
          Aujourd&apos;hui
        </button>
        <select className={`${inputCls} w-auto`} value={span} onChange={(e) => setSpan(Number(e.target.value))}>
          <option value={7}>7 jours</option>
          <option value={14}>14 jours</option>
          <option value={31}>1 mois</option>
          <option value={62}>2 mois</option>
        </select>
        <input className={`${inputCls} max-w-xs`} placeholder="Rechercher…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {view === "jobs" ? (
        <JobsGantt from={from} span={span} q={q} />
      ) : byItem.length === 0 ? (
        <Empty>Aucune réservation sur cette période</Empty>
      ) : (
        <div className="overflow-x-auto rounded-xl border-[2.5px] border-black shadow-comic">
          <div className="min-w-[900px]">
            {/* en-tête des jours */}
            <div className="sticky top-0 z-10 flex border-b-2 border-black bg-white">
              <div className="w-64 shrink-0 border-r-2 border-black" />
              <div className="grid flex-1" style={gridCols}>
                {days.map((d) => {
                  const we = d.getDay() === 0 || d.getDay() === 6;
                  const today = startOfDay(new Date()).getTime() === d.getTime();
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

            {byItem.map(([itemId, { name, devices }]) => (
              <div key={itemId} className="border-b-2 border-black">
                {/* ligne article + dispo par jour */}
                <div className="flex bg-black/[0.03]">
                  <Link href={`/inventory/${itemId}`} className="w-64 shrink-0 truncate border-r-2 border-black px-2 py-1 text-sm font-bold hover:underline">
                    {name}
                  </Link>
                  <div className="grid flex-1" style={gridCols}>
                    {days.map((d) => {
                      const n = freeOnDay(devices, d);
                      return (
                        <div key={d.getTime()} className="border-r border-black/10 py-1 text-center text-xs font-bold" style={{ backgroundColor: n < 0 ? "#f59b8f" : n === 0 ? "#fedec8" : "transparent" }}>
                          {n}
                        </div>
                      );
                    })}
                  </div>
                </div>
                {/* une ligne par n° de série */}
                {devices.map((dv) => (
                  <div key={dv.id} className="flex border-t border-black/10">
                    <div className="flex w-64 shrink-0 items-center justify-between border-r-2 border-black px-2 py-1 pl-5 text-xs">
                      <span>{dv.serial_number}</span>
                      {dv.status !== "ok" && (
                        <span className="rounded px-1 text-[9px] font-bold uppercase" style={{ backgroundColor: DEVICE_STATUS[dv.status].color }}>
                          {DEVICE_STATUS[dv.status].label}
                        </span>
                      )}
                    </div>
                    <div
                      className="relative flex-1"
                      style={dv.status !== "ok" ? { background: "repeating-linear-gradient(45deg, #fff, #fff 6px, #f3f3f3 6px, #f3f3f3 12px)" } : undefined}
                    >
                      <div className="absolute inset-0 grid" style={gridCols}>
                        {days.map((d) => (
                          <div key={d.getTime()} className={`border-r border-black/5 ${d.getDay() === 0 || d.getDay() === 6 ? "bg-black/[0.03]" : ""}`} />
                        ))}
                      </div>
                      {now >= from.getTime() && now < to.getTime() && <div className="absolute bottom-0 top-0 w-0.5 bg-black" style={{ left: `${pct(now)}%` }} />}
                      {res
                        .filter((r) => r.device_id === dv.id && r.jobs)
                        .map((r) => {
                          const j = r.jobs!;
                          const l = pct(new Date(j.starts_at).getTime());
                          const w = pct(new Date(j.ends_at).getTime()) - l;
                          return (
                            <Link
                              key={r.id}
                              href={`/jobs/${j.id}`}
                              title={`${j.number} · ${j.projects?.name} — ${j.name}`}
                              className="absolute top-0.5 bottom-0.5 truncate rounded border-[1.5px] border-black px-1 text-[10px] font-bold leading-[18px] hover:z-10 hover:shadow-comic-sm"
                              style={{ left: `${l}%`, width: `${Math.max(w, 0.8)}%`, backgroundColor: JOB_STATUS[j.status].color }}
                            >
                              {r.state === "out" && "● "}
                              {j.number} {j.projects?.name} — {j.name}
                            </Link>
                          );
                        })}
                      <div className="h-6" />
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-3 text-[11px]">
        {(["option", "confirmed", "out", "returned"] as JobStatus[]).map((s) => (
          <span key={s} className="flex items-center gap-1">
            <span className="inline-block h-3 w-5 rounded border border-black" style={{ backgroundColor: JOB_STATUS[s].color }} /> {JOB_STATUS[s].label}
          </span>
        ))}
        <span>● Sorti</span>
      </div>
    </div>
  );
}
