"use client";

import { useCallback, useState } from "react";
import { db } from "@/lib/supabase";
import { useRealtime } from "@/lib/useRealtime";

export type Bench = { id: string; name: string; sort_order: number };
type Taken = { bench_id: string; job: { id: string; number: string; name: string } | null };

/** bancs d'essai à cocher ; ceux déjà pris sur la période d'essais sont grisés */
export function BenchPicker({
  testsStart,
  testsEnd,
  jobId,
  value,
  onToggle,
}: {
  testsStart: string | null; // ISO
  testsEnd: string | null;
  jobId?: string;
  value: string[];
  onToggle: (benchId: string, on: boolean) => void;
}) {
  const [benches, setBenches] = useState<Bench[]>([]);
  const [taken, setTaken] = useState<Taken[]>([]);
  const ok = !!testsStart && !!testsEnd && testsEnd > testsStart;

  const load = useCallback(async () => {
    const { data } = await db().from("test_benches").select("id, name, sort_order").order("sort_order").order("name");
    setBenches((data ?? []) as Bench[]);
    if (!ok) return setTaken([]);
    let q = db()
      .from("job_benches")
      .select("bench_id, job:jobs(id, number, name)")
      .eq("active", true)
      .filter("period", "ov", `[${testsStart},${testsEnd})`);
    if (jobId) q = q.neq("job_id", jobId);
    const { data: t } = await q;
    setTaken((t ?? []) as unknown as Taken[]);
  }, [ok, testsStart, testsEnd, jobId]);
  useRealtime(["test_benches", "job_benches"], load, `bench-${jobId ?? "new"}-${testsStart}-${testsEnd}`);

  if (!benches.length) return null;
  return (
    <div>
      <span className="mb-0.5 block text-[9px] font-bold uppercase tracking-[0.15em] text-black/50">Test benches</span>
      <div className="flex flex-wrap gap-1">
        {benches.map((b) => {
          const t = taken.find((x) => x.bench_id === b.id);
          const on = value.includes(b.id);
          const disabled = !ok || (!!t && !on);
          return (
            <label
              key={b.id}
              title={t ? `${t.job?.number} — ${t.job?.name}` : undefined}
              className={`flex h-8 cursor-pointer items-center gap-1 rounded-lg border-2 px-2 text-xs font-bold ${
                on ? "border-black bg-black text-white" : t ? "border-black/20 bg-[#ffd5d2] text-black/50 line-through" : "border-black bg-white"
              } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
            >
              <input type="checkbox" className="hidden" checked={on} disabled={disabled} onChange={(e) => onToggle(b.id, e.target.checked)} />
              {b.name}
            </label>
          );
        })}
      </div>
    </div>
  );
}
