"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { db } from "@/lib/supabase";
import { DEVICE_STATUS, JOB_STATUS } from "@/lib/format";
import { useRealtime } from "@/lib/useRealtime";
import type { DeviceStatus, Job, JobStatus } from "@/lib/types";

const DAY = 86_400_000;
const COL = 76; // largeur d'un jour (px)
const startOfDay = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

type Dev = { id: string; serial_number: string; status: DeviceStatus };
type Res = { device_id: string; job: Use["job"] };
type Use = { qty: number; job: { id: string; number: string; name: string; status: JobStatus; starts_at: string; ends_at: string; projects: { name: string } | null } };

/**
 * Planning de l'article sélectionné : dispo restante par jour + jobs qui l'utilisent.
 * Fenêtre par défaut : du début du job − 3 jours à la fin du job + 3 jours, défilable jour par jour.
 */
export function ItemTimeline({
  job,
  itemId,
  itemName,
  serialized,
  refreshKey = "",
}: {
  job?: Job | null; // sans job (fiche article) : centré sur aujourd'hui
  itemId: string | null;
  itemName: string;
  serialized: boolean;
  refreshKey?: string;
}) {
  const [total, setTotal] = useState(0);
  const [uses, setUses] = useState<Use[]>([]);
  const [devs, setDevs] = useState<Dev[]>([]);
  const [res, setRes] = useState<Res[]>([]);
  const [mode, setMode] = useState<"qty" | "serial">(() =>
    typeof window !== "undefined" && localStorage.getItem("aynil-rent-tl-mode") === "serial" ? "serial" : "qty",
  );
  const setModeSaved = (m: "qty" | "serial") => {
    setMode(m);
    localStorage.setItem("aynil-rent-tl-mode", m);
  };
  const scroller = useRef<HTMLDivElement>(null);

  // un mois avant et après le job, défilable ; affichage calé sur 3 jours avant le job
  const BEFORE = 30;
  const [today] = useState(() => startOfDay(Date.now()));
  const refStart = job ? new Date(job.starts_at).getTime() : today;
  const refEnd = job ? new Date(job.ends_at).getTime() : today + DAY;
  const from = startOfDay(refStart) - BEFORE * DAY;
  const to = startOfDay(refEnd) + 31 * DAY;
  const days = useMemo(() => Array.from({ length: Math.round((to - from) / DAY) }, (_, i) => from + i * DAY), [from, to]);

  const load = useCallback(async () => {
    if (!itemId) return;
    const fromIso = new Date(from).toISOString();
    const toIso = new Date(to).toISOString();
    // total louable : unités OK (n° de série) ou stock (quantité)
    if (serialized) {
      const { count } = await db().from("devices").select("id", { count: "exact", head: true }).eq("item_id", itemId).eq("status", "ok");
      setTotal(count ?? 0);
    } else {
      const { data } = await db().from("stock_levels").select("quantity").eq("item_id", itemId);
      setTotal((data ?? []).reduce((s, r) => s + r.quantity, 0));
    }
    const { data } = await db()
      .from("job_lines")
      .select("quantity, job:jobs!inner(id, number, name, status, starts_at, ends_at, projects(name))")
      .eq("item_id", itemId)
      .lt("job.starts_at", toIso)
      .gt("job.ends_at", fromIso)
      .in("job.status", ["option", "confirmed", "out"]);
    // une ligne par job (plusieurs lignes du même article dans un job = quantités additionnées)
    const byJob = new Map<string, Use>();
    for (const r of (data ?? []) as unknown as { quantity: number; job: Use["job"] }[]) {
      const u = byJob.get(r.job.id);
      if (u) u.qty += r.quantity;
      else byJob.set(r.job.id, { qty: r.quantity, job: r.job });
    }
    setUses(Array.from(byJob.values()).sort((a, b) => a.job.starts_at.localeCompare(b.job.starts_at)));
    if (serialized) {
      const { data: d } = await db().from("devices").select("id, serial_number, status").eq("item_id", itemId).neq("status", "sold").order("serial_number");
      const list = (d ?? []) as Dev[];
      setDevs(list);
      if (list.length) {
        const { data: r } = await db()
          .from("reservations")
          .select("device_id, job:jobs!inner(id, number, name, status, starts_at, ends_at, projects(name))")
          .in("device_id", list.map((x) => x.id))
          .in("state", ["reserved", "out"])
          .lt("job.starts_at", toIso)
          .gt("job.ends_at", fromIso);
        setRes((r ?? []) as unknown as Res[]);
      } else setRes([]);
    } else {
      setDevs([]);
      setRes([]);
    }
    // refreshKey : change quand les quantités de l'article changent dans ce job → rechargement immédiat
    void refreshKey;
  }, [itemId, serialized, from, to, refreshKey]);

  useRealtime(["job_lines", "jobs", "devices", "stock_levels", "reservations"], load, `tl-${itemId}`);

  const recenter = useCallback(() => {
    if (scroller.current) scroller.current.scrollLeft = (BEFORE - 3) * COL;
  }, []);
  useEffect(() => {
    recenter();
  }, [recenter, itemId, job?.id]);

  if (!itemId) return <div className="py-6 text-center text-sm text-black/40">—</div>;

  const pct = (t: number) => Math.min(100, Math.max(0, ((t - from) / (to - from)) * 100));
  const usedOn = (d: number) =>
    uses.filter((u) => new Date(u.job.starts_at).getTime() < d + DAY && new Date(u.job.ends_at).getTime() > d).reduce((s, u) => s + u.qty, 0);
  const cols = { gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` };
  const jobStart = refStart;
  const jobEnd = refEnd;

  return (
    <div className="text-xs">
      <div className="mb-2 flex items-center gap-2">
        <button className="rounded border-2 border-black px-2 font-black" onClick={() => scroller.current?.scrollBy({ left: -COL, behavior: "smooth" })}>
          ◀
        </button>
        <button className="rounded border-2 border-black px-2 font-black" onClick={() => scroller.current?.scrollBy({ left: COL, behavior: "smooth" })}>
          ▶
        </button>
        <button className="text-[11px] font-bold uppercase underline" onClick={recenter}>
          Job
        </button>
        <span className="font-display text-sm uppercase">{itemName}</span>
        <span className="text-black/50">· {total} total</span>
        {serialized && (
          <div className="ml-auto flex overflow-hidden rounded border-2 border-black text-[11px] font-bold uppercase">
            {(["qty", "serial"] as const).map((m) => (
              <button key={m} className={`px-2 ${mode === m ? "bg-black text-white" : ""}`} onClick={() => setModeSaved(m)}>
                {m === "qty" ? "Quantity" : "Serials"}
              </button>
            ))}
          </div>
        )}
      </div>
      <div ref={scroller} className="overflow-x-auto rounded-lg border-2 border-black pb-1">
        <div style={{ width: days.length * COL }}>
          {/* jours */}
          <div className="grid border-b-2 border-black bg-black/[0.04]" style={cols}>
            {days.map((d) => {
              const inJob = d + DAY > jobStart && d < jobEnd;
              return (
                <div key={d} className={`border-r border-black/10 py-0.5 text-center text-[10px] font-bold ${inJob ? "bg-[#c6edfb]" : ""}`}>
                  {new Date(d).toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit" })}
                </div>
              );
            })}
          </div>
{serialized && mode === "serial" ? (
            devs.length === 0 ? (
              <div className="py-3 text-center text-black/40">—</div>
            ) : (
              devs.map((dv) => (
                <div
                  key={dv.id}
                  className="relative h-6 border-b border-black/10"
                  style={{ backgroundColor: dv.status === "ok" ? undefined : DEVICE_STATUS[dv.status].color }}
                >
                  {res
                    .filter((r) => r.device_id === dv.id)
                    .map((r) => {
                      const l = pct(new Date(r.job.starts_at).getTime());
                      const w = pct(new Date(r.job.ends_at).getTime()) - l;
                      const self = r.job.id === job?.id;
                      return (
                        <Link
                          key={r.job.id}
                          href={`/jobs/${r.job.id}`}
                          title={`${dv.serial_number} · ${r.job.number} · ${r.job.projects?.name} — ${r.job.name}`}
                          className={`absolute top-0.5 bottom-0.5 truncate rounded border-[1.5px] px-1 text-[10px] font-bold leading-[18px] ${self ? "border-black" : "border-black/50"}`}
                          style={{ left: `${l}%`, width: `${Math.max(w, 1)}%`, backgroundColor: JOB_STATUS[r.job.status].color }}
                        >
                          {r.job.number} {r.job.projects?.name} — {r.job.name}
                        </Link>
                      );
                    })}
                  <span className="sticky left-0 z-10 inline-block bg-white/90 px-1 text-[10px] font-bold leading-6">
                    {dv.serial_number}
                    {dv.status !== "ok" && <span className="ml-1 text-black/50">{DEVICE_STATUS[dv.status].label}</span>}
                  </span>
                </div>
              ))
            )
          ) : (
            <>
                    {/* dispo restante par jour */}
          <div className="grid border-b border-black/20" style={cols}>
            {days.map((d) => {
              const n = total - usedOn(d);
              return (
                <div
                  key={d}
                  className="border-r border-black/10 py-0.5 text-center text-sm font-bold"
                  style={{ backgroundColor: n < 0 ? "#f59b8f" : n === 0 ? "#fedec8" : "transparent" }}
                >
                  {n}
                </div>
              );
            })}
          </div>
          {/* jobs */}
          {uses.length === 0 ? (
            <div className="py-3 text-center text-black/40">—</div>
          ) : (
            uses.map((u) => {
              const l = pct(new Date(u.job.starts_at).getTime());
              const w = pct(new Date(u.job.ends_at).getTime()) - l;
              const self = u.job.id === job?.id;
              return (
                <div key={u.job.id} className="relative h-6 border-b border-black/5">
                  <Link
                    href={`/jobs/${u.job.id}`}
                    title={`${u.job.number} · ${u.job.projects?.name} — ${u.job.name}`}
                    className={`absolute top-0.5 bottom-0.5 truncate rounded border-[1.5px] px-1 text-[10px] font-bold leading-[18px] ${self ? "border-black" : "border-black/50"}`}
                    style={{ left: `${l}%`, width: `${Math.max(w, 1)}%`, backgroundColor: JOB_STATUS[u.job.status].color }}
                  >
                    {u.qty} · {u.job.number} {u.job.projects?.name} — {u.job.name}
                  </Link>
                </div>
              );
            })
          )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
