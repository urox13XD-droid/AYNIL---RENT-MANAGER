import type { DeviceStatus, JobStatus } from "./types";

export const eur = (n: number | null | undefined) =>
  (n ?? 0).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });

export const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "";

export const fmtDateTime = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" })
    : "";

/** ISO → valeur pour <input type="datetime-local"> (heure locale) */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export const fromLocalInput = (v: string) => new Date(v).toISOString();

/** nombre de jours calendaires couverts par une période (arrondi au jour supérieur) */
export function daysBetween(fromIso: string, toIso: string): number {
  const ms = new Date(toIso).getTime() - new Date(fromIso).getTime();
  return Math.max(1, Math.ceil(ms / 86_400_000));
}

// pastels AYNIL (mêmes teintes que Check List)
export const JOB_STATUS: Record<JobStatus, { label: string; color: string }> = {
  draft: { label: "Brouillon", color: "#ececec" },
  option: { label: "Option", color: "#f8e6a0" },
  confirmed: { label: "Confirmé", color: "#c6edfb" },
  out: { label: "Dehors", color: "#baf3db" },
  returned: { label: "Rentré", color: "#dfd8fd" },
  closed: { label: "Clôturé", color: "#d9d9d9" },
  cancelled: { label: "Annulé", color: "#ffd5d2" },
};

export const DEVICE_STATUS: Record<DeviceStatus | "out" | "in_stock", { label: string; color: string }> = {
  ok: { label: "OK", color: "#baf3db" },
  in_stock: { label: "Au stock", color: "#baf3db" },
  out: { label: "Dehors", color: "#fedec8" },
  maintenance: { label: "Maintenance", color: "#f8e6a0" },
  hs: { label: "HS", color: "#ffd5d2" },
  lost: { label: "Perdu", color: "#ffd5d2" },
  sold: { label: "Vendu", color: "#d9d9d9" },
};

/** libellé "CATÉGORIE › SOUS-CATÉGORIE" */
export function categoryPath(cats: { id: string; parent_id: string | null; name: string }[], id: string | null): string {
  const c = cats.find((x) => x.id === id);
  if (!c) return "";
  const parent = c.parent_id ? cats.find((x) => x.id === c.parent_id) : null;
  return parent ? `${parent.name} › ${c.name}` : c.name;
}

/** catégories triées : chaque catégorie suivie de ses sous-catégories */
export function sortedCategories<T extends { id: string; parent_id: string | null; name: string; sort_order: number }>(cats: T[]): T[] {
  const by = (a: T, b: T) => a.sort_order - b.sort_order || a.name.localeCompare(b.name);
  const out: T[] = [];
  for (const top of cats.filter((c) => !c.parent_id).sort(by)) {
    out.push(top, ...cats.filter((c) => c.parent_id === top.id).sort(by));
  }
  return out;
}
