"use client";

import { useRef, useState } from "react";
import { inputCls, PageTitle } from "@/components/ui";
import { JOB_STATUS } from "@/lib/format";
import { JobsGantt, type GanttHandle } from "@/components/planning/JobsGantt";
import type { JobStatus } from "@/lib/types";

export default function PlanningPage() {
  const gantt = useRef<GanttHandle>(null);
  const [q, setQ] = useState("");
  const [view, setView] = useState<"jobs" | "benches">("jobs");
  const btn = "rounded-lg border-2 border-black px-2 py-1 text-xs font-bold uppercase hover:bg-black hover:text-white";

  return (
    <div>
      <PageTitle>Planning</PageTitle>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-lg border-2 border-black text-xs font-bold uppercase">
          {(["jobs", "benches"] as const).map((v) => (
            <button key={v} className={`px-2 py-1 ${view === v ? "bg-black text-white" : ""}`} onClick={() => setView(v)}>
              {v === "jobs" ? "Jobs" : "Test benches"}
            </button>
          ))}
        </div>
        <button className={btn} onClick={() => gantt.current?.scrollDays(-7)}>
          ◀
        </button>
        <button className={btn} onClick={() => gantt.current?.scrollDays(7)}>
          ▶
        </button>
        <button className={btn} onClick={() => gantt.current?.goTo(new Date())}>
          Today
        </button>
        <input type="date" className={`${inputCls} w-auto`} onChange={(e) => e.target.value && gantt.current?.goTo(new Date(`${e.target.value}T00:00:00`))} />
        <input className={`${inputCls} max-w-xs`} placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="ml-auto flex flex-wrap gap-3 text-[11px]">
          {(["option", "confirmed", "out", "returned"] as JobStatus[]).map((s) => (
            <span key={s} className="flex items-center gap-1">
              <span className="inline-block h-3 w-5 rounded border border-black" style={{ backgroundColor: JOB_STATUS[s].color }} /> {JOB_STATUS[s].label}
            </span>
          ))}
        </div>
      </div>
      <JobsGantt ref={gantt} q={q} view={view} />
    </div>
  );
}
