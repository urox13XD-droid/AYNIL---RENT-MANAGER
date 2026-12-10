"use client";

import { fromLocalInput, toLocalInput } from "@/lib/format";
import type { Job } from "@/lib/types";

export type Periods = { testsStart: string; testsEnd: string; shootStart: string; shootEnd: string; returnAt: string };
export const EMPTY_PERIODS: Periods = { testsStart: "", testsEnd: "", shootStart: "", shootEnd: "", returnAt: "" };

export function periodsFromJob(j: Job): Periods {
  const v = (x?: string | null) => (x ? toLocalInput(x) : "");
  return {
    testsStart: v(j.tests_start),
    testsEnd: v(j.tests_end),
    shootStart: v(j.shoot_start ?? j.starts_at),
    shootEnd: v(j.shoot_end ?? j.ends_at),
    returnAt: v(j.return_at),
  };
}

/** colonnes du job + période bloquée au planning : du premier jour (essais ou tournage) au retour */
export function periodsToRow(p: Periods): { row: Partial<Job>; error: string | null } {
  const iso = (x: string) => (x ? fromLocalInput(x) : null);
  if (!p.shootStart || !p.shootEnd) return { row: {}, error: "Dates de tournage manquantes." };
  const starts = [p.testsStart, p.shootStart].filter(Boolean).sort()[0];
  const ends = [p.returnAt, p.shootEnd, p.testsEnd].filter(Boolean).sort().reverse()[0];
  if (ends <= starts) return { row: {}, error: "Dates incohérentes." };
  if (p.testsStart && p.testsEnd && p.testsEnd < p.testsStart) return { row: {}, error: "Dates d'essais incohérentes." };
  if (p.shootEnd < p.shootStart) return { row: {}, error: "Dates de tournage incohérentes." };
  return {
    row: {
      tests_start: iso(p.testsStart),
      tests_end: iso(p.testsEnd),
      shoot_start: iso(p.shootStart),
      shoot_end: iso(p.shootEnd),
      return_at: iso(p.returnAt),
      starts_at: fromLocalInput(starts),
      ends_at: fromLocalInput(ends),
    },
    error: null,
  };
}

const lab = "mb-0.5 block text-[9px] font-bold uppercase tracking-[0.15em] text-black/50";
const inp = "h-8 rounded-lg border-2 border-black bg-white px-1.5 text-sm outline-none focus:shadow-comic-sm";

/** saisie Essais du / au · Tournage du / au · Retour le */
export function JobPeriodsFields({ value, onChange }: { value: Periods; onChange: (p: Periods) => void }) {
  const f = (k: keyof Periods) => (
    <input type="datetime-local" className={inp} value={value[k]} onChange={(e) => onChange({ ...value, [k]: e.target.value })} />
  );
  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
      <div>
        <span className={lab}>Essais du / au</span>
        <div className="flex gap-1">
          {f("testsStart")}
          {f("testsEnd")}
        </div>
      </div>
      <div>
        <span className={lab}>Tournage du / au</span>
        <div className="flex gap-1">
          {f("shootStart")}
          {f("shootEnd")}
        </div>
      </div>
      <div>
        <span className={lab}>Retour le</span>
        {f("returnAt")}
      </div>
    </div>
  );
}
