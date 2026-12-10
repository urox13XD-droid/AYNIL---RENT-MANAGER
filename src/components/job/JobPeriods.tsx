"use client";

import { fromLocalInput, toLocalInput } from "@/lib/format";
import type { Job } from "@/lib/types";

export type Periods = { testsStart: string; testsEnd: string; shootStart: string; shootEnd: string; returnAt: string; shootDays: string };
export const EMPTY_PERIODS: Periods = { testsStart: "", testsEnd: "", shootStart: "", shootEnd: "", returnAt: "", shootDays: "" };

/** jours de tournage d'après les dates : du 14 au 20 = 6 (minimum 1) */
export function autoShootDays(start: string, end: string): number {
  if (!start || !end) return 1;
  const d = (x: string) => Date.UTC(+x.slice(0, 4), +x.slice(5, 7) - 1, +x.slice(8, 10));
  return Math.max(1, Math.round((d(end) - d(start)) / 86_400_000));
}
/** jours de tournage facturés d'un job */
export function shootDays(j: Job): number {
  if (j.shoot_days != null) return Number(j.shoot_days);
  const v = (x?: string | null) => (x ? toLocalInput(x).slice(0, 10) : "");
  return autoShootDays(v(j.shoot_start ?? j.starts_at), v(j.shoot_end ?? j.ends_at));
}

export function periodsFromJob(j: Job): Periods {
  const v = (x?: string | null) => (x ? toLocalInput(x).slice(0, 10) : "");
  return {
    testsStart: v(j.tests_start),
    testsEnd: v(j.tests_end),
    shootStart: v(j.shoot_start ?? j.starts_at),
    shootEnd: v(j.shoot_end ?? j.ends_at),
    returnAt: v(j.return_at),
    shootDays: j.shoot_days != null ? String(Number(j.shoot_days)) : "",
  };
}

// jours entiers : début à 00:00, fin à 23:59 (heure locale)
const dayStart = (d: string) => fromLocalInput(`${d}T00:00`);
const dayEnd = (d: string) => fromLocalInput(`${d}T23:59`);

/** colonnes du job + période bloquée au planning : du premier jour (essais ou tournage) au retour */
export function periodsToRow(p: Periods): { row: Partial<Job>; error: string | null } {
  if (!p.shootStart || !p.shootEnd) return { row: {}, error: "Shoot dates missing." };
  if (p.testsStart && p.testsEnd && p.testsEnd < p.testsStart) return { row: {}, error: "Test dates inconsistent." };
  if (p.shootEnd < p.shootStart) return { row: {}, error: "Shoot dates inconsistent." };
  const starts = [p.testsStart, p.shootStart].filter(Boolean).sort()[0];
  const ends = [p.returnAt, p.shootEnd, p.testsEnd].filter(Boolean).sort().reverse()[0];
  if (ends < starts) return { row: {}, error: "Dates inconsistent." };
  return {
    row: {
      tests_start: p.testsStart ? dayStart(p.testsStart) : null,
      tests_end: p.testsEnd ? dayEnd(p.testsEnd) : null,
      shoot_start: dayStart(p.shootStart),
      shoot_end: dayEnd(p.shootEnd),
      return_at: p.returnAt ? dayEnd(p.returnAt) : null,
      shoot_days: p.shootDays && Number(p.shootDays) > 0 && Number(p.shootDays) !== autoShootDays(p.shootStart, p.shootEnd) ? Number(p.shootDays) : null,
      starts_at: dayStart(starts),
      ends_at: dayEnd(ends),
    },
    error: null,
  };
}

const lab = "w-12 text-[9px] font-bold uppercase tracking-[0.12em] text-black/50";
const inp = "h-6 w-[118px] rounded border-[1.5px] border-black bg-white px-1 text-xs outline-none focus:shadow-comic-sm";

/** petit encart : Tests du / au · Shoot du / au · Return le (+ lignes en plus : bancs…) */
export function JobPeriodsFields({ value, onChange, children }: { value: Periods; onChange: (p: Periods) => void; children?: React.ReactNode }) {
  const f = (k: keyof Periods) => <input type="date" className={inp} value={value[k]} onChange={(e) => onChange({ ...value, [k]: e.target.value })} />;
  return (
    <div className="inline-flex flex-col gap-1 rounded-lg border-2 border-black bg-white p-1.5">
      <div className="flex items-center gap-1">
        <span className={lab}>Tests</span>
        {f("testsStart")}
        {f("testsEnd")}
      </div>
      <div className="flex items-center gap-1">
        <span className={lab}>Shoot</span>
        {f("shootStart")}
        {f("shootEnd")}
      </div>
      <div className="flex items-center gap-1">
        <span className={lab}>Days</span>
        <input
          type="number"
          min={0.5}
          step={0.5}
          className={`${inp} !w-16 text-center`}
          value={value.shootDays || autoShootDays(value.shootStart, value.shootEnd)}
          onChange={(e) => onChange({ ...value, shootDays: e.target.value })}
        />
      </div>
      <div className="flex items-center gap-1">
        <span className={lab}>Return</span>
        {f("returnAt")}
      </div>
      {children}
    </div>
  );
}
