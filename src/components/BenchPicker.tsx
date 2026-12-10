"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { db } from "@/lib/supabase";
import { useRealtime } from "@/lib/useRealtime";

export type Bench = { id: string; name: string; sort_order: number };
type Taken = { bench_id: string; job: { id: string; number: string; name: string } | null };

/** bancs d'essai : petit menu déroulant à cocher ; ceux déjà pris sur la période d'essais sont grisés */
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
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  if (!benches.length) return null;
  const names = benches.filter((b) => value.includes(b.id)).map((b) => b.name);

  return (
    <div ref={box} className="relative flex items-center gap-1">
      <span className="w-12 text-[9px] font-bold uppercase tracking-[0.12em] text-black/50">Bench</span>
      <button
        type="button"
        disabled={!ok}
        onClick={() => setOpen(!open)}
        className="flex h-6 w-[240px] items-center justify-between rounded border-[1.5px] border-black bg-white px-1 text-left text-xs disabled:opacity-40"
      >
        <span className="truncate">{names.length ? names.join(", ") : "—"}</span>
        <span className="text-[9px]">▼</span>
      </button>
      {open && (
        <div className="absolute left-[52px] top-7 z-40 w-[240px] rounded-lg border-2 border-black bg-white py-1 shadow-comic-sm">
          {benches.map((b) => {
            const t = taken.find((x) => x.bench_id === b.id);
            const on = value.includes(b.id);
            const disabled = !!t && !on;
            return (
              <label
                key={b.id}
                className={`flex items-center gap-2 px-2 py-0.5 text-xs ${disabled ? "cursor-not-allowed text-black/40" : "cursor-pointer hover:bg-[#c9dcf5]"}`}
              >
                <input type="checkbox" checked={on} disabled={disabled} onChange={(e) => onToggle(b.id, e.target.checked)} />
                <span className="font-bold">{b.name}</span>
                {t && <span className="ml-auto truncate text-[10px]">{t.job?.number}</span>}
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
