import type { JobLine, Quote } from "./types";

export type PricedLine = JobLine & { unit: number; total: number; isAccessory: boolean };

export type QuoteTotals = {
  lines: PricedLine[];
  subtotal: number;      // somme des lignes
  discount: number;      // remise globale
  afterDiscount: number;
  insurance: number;
  totalHT: number;
  vat: number;
  totalTTC: number;
  isFixed: boolean;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Calcul d'un devis :
 *   ligne = prix unitaire/jour × quantité × jours facturés × (1 - remise ligne)
 *   (les articles associés marqués "inclus" valent 0)
 *   puis remise globale %, puis assurance % sur le montant remisé.
 *   Si un prix forfaitaire est saisi, il remplace le total HT.
 */
export function computeQuote(lines: JobLine[], q: Quote): QuoteTotals {
  const priced: PricedLine[] = lines.map((l) => {
    const unit = Number(l.unit_price ?? l.items?.daily_rate ?? 0);
    const groupDiscount = Number(l.group?.discount_pct ?? 0);
    const total = l.is_free
      ? 0
      : round2(unit * l.quantity * Number(q.billable_days) * (1 - Number(l.discount_pct) / 100) * (1 - groupDiscount / 100));
    return { ...l, unit, total, isAccessory: !!l.parent_line_id };
  });
  const subtotal = round2(priced.reduce((s, l) => s + l.total, 0));
  const discount = round2(subtotal * (Number(q.discount_pct) / 100));
  const afterDiscount = round2(subtotal - discount);
  const insurance = round2(afterDiscount * (Number(q.insurance_pct) / 100));
  const isFixed = q.fixed_total !== null && q.fixed_total !== undefined;
  const totalHT = isFixed ? Number(q.fixed_total) : round2(afterDiscount + insurance);
  const vat = round2(totalHT * (Number(q.vat_pct) / 100));
  return { lines: priced, subtotal, discount, afterDiscount, insurance, totalHT, vat, totalTTC: round2(totalHT + vat), isFixed };
}

/** nom affiché d'une ligne (article d'inventaire ou ligne libre) */
export const lineName = (l: JobLine) => l.items?.name ?? l.custom_name ?? "";

/** ids des lignes parentes qui ouvrent un nouveau groupe (pour afficher l'intitulé du groupe) */
export function groupStarts(ordered: JobLine[]): Set<string> {
  const starts = new Set<string>();
  let last: string | null | undefined;
  for (const l of ordered) {
    if (l.parent_line_id) continue;
    const g = l.group_id ?? null;
    if (g && g !== last) starts.add(l.id);
    last = g;
  }
  return starts;
}
export const groupName = (l: JobLine) => l.group?.name ?? l.group_label ?? "";

/**
 * ordonne les lignes : par groupe, puis par importance de catégorie (caméras, optiques, F.I.Z.…), puis par nom ;
 * chaque article est suivi de ses associés
 */
export function orderLines<T extends JobLine>(lines: T[], rank?: Map<string | null, number>): T[] {
  const r = (l: T) => rank?.get(l.items?.category_id ?? null) ?? 999;
  const ids = new Set(lines.map((l) => l.id));
  const anchored = (l: T) => !!l.anchor_line_id && ids.has(l.anchor_line_id);
  const parents = lines
    .filter((l) => !l.parent_line_id && !anchored(l))
    .sort(
      (a, b) =>
        (a.group_id ? 1 : 0) - (b.group_id ? 1 : 0) ||
        (a.group?.sort_order ?? 0) - (b.group?.sort_order ?? 0) ||
        (a.group?.created_at ?? "").localeCompare(b.group?.created_at ?? "") ||
        r(a) - r(b) ||
        lineName(a).localeCompare(lineName(b)),
    );
  const out: T[] = [];
  const seen = new Set<string>();
  const push = (p: T) => {
    if (seen.has(p.id)) return;
    seen.add(p.id);
    out.push(p);
    out.push(...lines.filter((l) => l.parent_line_id === p.id).sort((a, b) => a.sort_order - b.sort_order));
    lines.filter((l) => l.parent_line_id === p.id).forEach((c) => seen.add(c.id));
    // lignes libres rattachées : juste après l'article et ses associés, dans l'ordre de création
    lines
      .filter((l) => l.anchor_line_id === p.id && !l.parent_line_id)
      .sort((a, b) => ((a as JobLine & { created_at?: string }).created_at ?? "").localeCompare((b as JobLine & { created_at?: string }).created_at ?? ""))
      .forEach(push);
  };
  parents.forEach(push);
  out.push(...lines.filter((l) => !seen.has(l.id)));
  return out;
}
