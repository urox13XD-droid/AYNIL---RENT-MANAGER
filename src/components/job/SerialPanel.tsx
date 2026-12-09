"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Badge, Empty } from "@/components/ui";
import { db } from "@/lib/supabase";
import { DEVICE_STATUS } from "@/lib/format";
import { useRealtime } from "@/lib/useRealtime";
import type { DeviceAvailability, Job, JobLine, Reservation } from "@/lib/types";

/**
 * Encart de droite : numéros de série de l'article sélectionné sur la période du job.
 * Clic sur un n° disponible → chargé dans la liste et bloqué au planning.
 */
export function SerialPanel({
  job,
  line,
  reservations,
  onReserve,
  onRelease,
}: {
  job: Job;
  line: JobLine | null;
  reservations: Reservation[];
  onReserve: (deviceId: string) => void;
  onRelease: (reservationId: string) => void;
}) {
  const [rows, setRows] = useState<DeviceAvailability[]>([]);
  const [qtyAvail, setQtyAvail] = useState<number | null>(null);
  const [showBusy, setShowBusy] = useState(false);

  const load = useCallback(async () => {
    if (!line) return;
    if (line.items?.serialized) {
      const { data } = await db().rpc("device_availability", { p_item: line.item_id, p_from: job.starts_at, p_to: job.ends_at, p_site: job.site_id });
      setRows((data ?? []) as DeviceAvailability[]);
    } else {
      const { data } = await db().rpc("quantity_available", {
        p_item: line.item_id,
        p_from: job.starts_at,
        p_to: job.ends_at,
        p_site: job.site_id,
        p_exclude_job: job.id,
      });
      setQtyAvail(data as number);
    }
  }, [line, job]);

  useRealtime(["reservations", "devices", "job_lines"], load, `panel-${line?.id}`);

  if (!line) {
    return <Empty>Sélectionner une ligne pour voir les numéros de série disponibles</Empty>;
  }

  const mine = reservations.filter((r) => r.job_line_id === line.id && r.state !== "cancelled");

  if (!line.items?.serialized) {
    return (
      <div className="text-sm">
        <div className="font-display text-lg uppercase">{line.items?.name}</div>
        <p className="mt-2">Article géré en quantité.</p>
        <p className="mt-1">
          Disponible sur la période (hors ce job) : <b>{qtyAvail ?? "…"}</b>
        </p>
        {qtyAvail !== null && line.quantity > qtyAvail && <Badge color="#ffd5d2">Manque {line.quantity - qtyAvail}</Badge>}
      </div>
    );
  }

  const otherHere = new Set(reservations.filter((r) => r.state !== "cancelled").map((r) => r.device_id));
  const free = rows.filter((r) => r.available && !otherHere.has(r.device_id));
  const busy = rows.filter((r) => !r.available && !mine.some((m) => m.device_id === r.device_id));

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div>
        <div className="font-display text-lg uppercase leading-tight">{line.items?.name}</div>
        <div className="text-xs text-black/60">
          Chargés {mine.length} / {line.quantity}
        </div>
      </div>

      {mine.length > 0 && (
        <div>
          <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.15em] text-black/60">Sur ce job</div>
          <ul className="flex flex-col gap-1">
            {mine.map((r) => (
              <li key={r.id} className="flex items-center justify-between rounded-md border-2 border-black bg-[#c6edfb] px-2 py-1">
                <span className="font-bold">{r.devices?.serial_number}</span>
                <span className="flex items-center gap-2">
                  {r.state === "out" && <Badge color="#baf3db">Sorti</Badge>}
                  {r.state === "reserved" && (
                    <button title="Retirer" className="font-black hover:opacity-50" onClick={() => onRelease(r.id)}>
                      ×
                    </button>
                  )}
                </span>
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

      <label className="flex items-center gap-1.5 text-xs font-semibold">
        <input type="checkbox" checked={showBusy} onChange={(e) => setShowBusy(e.target.checked)} />
        Afficher les n° déjà sur un job / indisponibles ({busy.length})
      </label>
      {showBusy && (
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
      )}
    </div>
  );
}
