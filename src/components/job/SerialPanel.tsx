"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Badge, Button, Empty } from "@/components/ui";
import { db } from "@/lib/supabase";
import { DEVICE_STATUS } from "@/lib/format";
import { useRealtime } from "@/lib/useRealtime";
import type { DeviceAvailability, Job, Reservation } from "@/lib/types";

export type PanelItem = { id: string; name: string; serialized: boolean };

/**
 * Encart de droite : numéros de série de l'article sélectionné (dans la liste ou dans l'inventaire).
 * Clic sur un n° → chargé dans la liste et bloqué au planning.
 */
export function SerialPanel({
  job,
  item,
  lineId,
  reservations,
  onReserve,
  onRelease,
  onAddQty,
}: {
  job: Job;
  item: PanelItem | null;
  lineId: string | null;
  reservations: Reservation[];
  onReserve: (deviceId: string) => void;
  onRelease: (reservationId: string) => void;
  onAddQty: () => void;
}) {
  const [rows, setRows] = useState<DeviceAvailability[]>([]);
  const [qtyAvail, setQtyAvail] = useState<number | null>(null);
  const [thisSite, setThisSite] = useState(false); // « Même site que le job »
  const [onlyFree, setOnlyFree] = useState(true); // « Masquer les n° utilisés »

  const load = useCallback(async () => {
    if (!item) return;
    const p_site = thisSite ? job.site_id : null;
    if (item.serialized) {
      const { data } = await db().rpc("device_availability", { p_item: item.id, p_from: job.starts_at, p_to: job.ends_at, p_site });
      setRows((data ?? []) as DeviceAvailability[]);
    } else {
      const { data } = await db().rpc("quantity_available", {
        p_item: item.id,
        p_from: job.starts_at,
        p_to: job.ends_at,
        p_site,
        p_exclude_job: job.id,
      });
      setQtyAvail(data as number);
    }
  }, [item, job, thisSite]);

  useRealtime(["reservations", "devices", "job_lines"], load, `panel-${item?.id}`);

  if (!item) return <Empty>Sélectionner un article</Empty>;

  const filters = (
    <div className="flex flex-col gap-1 border-y border-black/15 py-2 text-xs font-semibold">
      <label className="flex items-center gap-1.5">
        <input type="checkbox" checked={onlyFree} onChange={(e) => setOnlyFree(e.target.checked)} /> Masquer les n° utilisés
      </label>
      <label className="flex items-center gap-1.5">
        <input type="checkbox" checked={thisSite} onChange={(e) => setThisSite(e.target.checked)} /> Même site que le job
      </label>
    </div>
  );

  const title = <div className="font-display text-lg uppercase leading-tight">{item.name}</div>;

  if (!item.serialized) {
    return (
      <div className="flex flex-col gap-3 text-sm">
        {title}
        {filters}
        <div>
          Dispo : <b>{qtyAvail ?? "…"}</b>
        </div>
        {!lineId && (
          <Button variant="solid" onClick={onAddQty}>
            Ajouter à la liste
          </Button>
        )}
      </div>
    );
  }

  const mine = lineId ? reservations.filter((r) => r.job_line_id === lineId && r.state !== "cancelled") : [];
  const onThisJob = new Set(reservations.filter((r) => r.state !== "cancelled").map((r) => r.device_id));
  const free = rows.filter((r) => r.available && !onThisJob.has(r.device_id));
  const busy = rows.filter((r) => !r.available && !onThisJob.has(r.device_id));

  return (
    <div className="flex flex-col gap-3 text-sm">
      {title}
      {filters}

      {mine.length > 0 && (
        <div>
          <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.15em] text-black/60">Sur ce job</div>
          <ul className="flex flex-col gap-1">
            {mine.map((r) => (
              <li key={r.id} className="flex items-center justify-between rounded-md border-2 border-black bg-[#c6edfb] px-2 py-1">
                <span className="font-bold">{r.devices?.serial_number}</span>
                {r.state === "out" ? (
                  <Badge color="#baf3db">Sorti</Badge>
                ) : (
                  <button title="Retirer" className="font-black hover:opacity-50" onClick={() => onRelease(r.id)}>
                    ×
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.15em] text-black/60">Disponibles ({free.length})</div>
        {free.length === 0 ? (
          <div className="text-xs text-black/50">Aucun</div>
        ) : (
          <ul className="flex flex-col gap-1">
            {free.map((r) => (
              <li key={r.device_id}>
                <button
                  onClick={() => onReserve(r.device_id)}
                  className="flex w-full items-center justify-between rounded-md border-2 border-black px-2 py-1 text-left transition hover:bg-black hover:text-white"
                >
                  <span className="font-bold">{r.serial_number}</span>
                  <span className="text-[10px] opacity-60">{r.location_name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {!onlyFree && (
        <div>
          <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.15em] text-black/60">Pris ou indisponibles ({busy.length})</div>
          <ul className="flex flex-col gap-1">
            {busy.map((r) => (
              <li key={r.device_id} className="rounded-md border-2 border-dashed border-black/40 px-2 py-1 text-black/70">
                <div className="flex items-center justify-between">
                  <span className="font-bold">{r.serial_number}</span>
                  {r.status !== "ok" ? (
                    <Badge color={DEVICE_STATUS[r.status].color}>{DEVICE_STATUS[r.status].label}</Badge>
                  ) : (
                    <Badge color="#fedec8">Pris</Badge>
                  )}
                </div>
                {r.conflict_job_id && (
                  <Link href={`/jobs/${r.conflict_job_id}`} className="text-[11px] underline">
                    {r.conflict_job_number} · {r.conflict_job_name}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
