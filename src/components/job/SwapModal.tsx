"use client";

import { useCallback, useMemo, useState } from "react";
import { useRealtime } from "@/lib/useRealtime";
import { Badge, ErrorBox, inputCls, Modal } from "@/components/ui";
import { IconSwap } from "@/components/icons";
import { db } from "@/lib/supabase";
import { DEVICE_STATUS } from "@/lib/format";
import { matchWords, useCatalog, type CatalogItem } from "@/lib/useCatalog";
import type { DeviceAvailability, Job, JobLine, Reservation } from "@/lib/types";

/** échange d'un n° de série (ou de l'article) d'une ligne, sans toucher au prix */
export function SwapModal({
  job,
  line,
  reservations,
  onSwap,
  onClose,
  onDone,
}: {
  onSwap: (fromDevice: string | null, toItem: string, toDevice: string | null) => Promise<boolean>;
  job: Job;
  line: JobLine;
  reservations: Reservation[]; // réservations actives de la ligne
  onClose: () => void;
  onDone: () => void;
}) {
  const catalog = useCatalog();
  const [from, setFrom] = useState<string | null>(reservations[0]?.device_id ?? null);
  const [q, setQ] = useState("");
  const [target, setTarget] = useState<CatalogItem | null>(null);
  const [devs, setDevs] = useState<DeviceAvailability[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const current: CatalogItem | null = useMemo(
    () => (line.item_id ? (catalog?.items.find((i) => i.id === line.item_id) ?? null) : null),
    [catalog, line.item_id],
  );
  const item = target ?? current;
  const [now] = useState(() => Date.now());
  const start = new Date(Math.max(now, new Date(job.starts_at).getTime())).toISOString();

  const loadDevs = useCallback(async () => {
    if (!item?.serialized) return setDevs([]);
    const { data } = await db().rpc("device_availability", { p_item: item.id, p_from: start, p_to: job.ends_at, p_site: null });
    setDevs((data ?? []) as DeviceAvailability[]);
  }, [item, start, job.ends_at]);
  useRealtime(["reservations", "devices"], loadDevs, `swap-${line.id}-${item?.id}`);

  const results = useMemo(() => {
    const t = q.trim();
    if (!t || !catalog) return [];
    return catalog.items.filter((i) => matchWords(i.name, t)).slice(0, 60);
  }, [q, catalog]);

  async function swap(toItem: string, toDevice: string | null) {
    setBusy(true);
    setError(null);
    const ok = await onSwap(from, toItem, toDevice);
    setBusy(false);
    if (ok) onDone();
    else onClose(); // le message d'erreur s'affiche en haut du job
  }

  const name = (r: Reservation) => r.devices?.serial_number ?? "—";

  return (
    <Modal open onClose={onClose} title={line.items?.name ?? ""}>
      <div className="flex flex-col gap-3 text-sm">
        {reservations.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {reservations.map((r) => (
              <button
                key={r.id}
                onClick={() => setFrom(r.device_id)}
                className={`rounded-lg border-2 border-black px-2 py-0.5 text-xs font-bold ${from === r.device_id ? "bg-black text-white" : "bg-white"}`}
              >
                {name(r)}
              </button>
            ))}
            <span className="flex items-center px-1">
              <IconSwap className="h-4 w-4" />
            </span>
          </div>
        )}

        <input className={inputCls} placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />

        {q.trim() && !target ? (
          <ul className="max-h-72 overflow-y-auto rounded-lg border-2 border-black">
            {results.map((i) => (
              <li key={i.id}>
                <button className="w-full border-b border-black/10 px-2 py-1 text-left text-xs font-semibold hover:bg-[#c9dcf5]" onClick={() => setTarget(i)}>
                  {i.name}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          item && (
            <div>
              <div className="mb-1 flex items-center gap-2">
                <span className="font-display uppercase">{item.name}</span>
                {target && (
                  <button className="text-[11px] font-bold uppercase underline" onClick={() => setTarget(null)}>
                    ×
                  </button>
                )}
              </div>
              {item.serialized ? (
                <ul className="max-h-72 overflow-y-auto rounded-lg border-2 border-black">
                  {devs
                    .filter((d) => d.device_id !== from)
                    .map((d) => (
                      <li key={d.device_id}>
                        <button
                          disabled={!d.available || busy}
                          onClick={() => void swap(item.id, d.device_id)}
                          className="flex w-full items-center justify-between gap-2 border-b border-black/10 px-2 py-1 text-left text-xs font-semibold hover:bg-[#c9dcf5] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                        >
                          <span>{d.serial_number}</span>
                          {d.status !== "ok" ? (
                            <Badge color={DEVICE_STATUS[d.status as keyof typeof DEVICE_STATUS]?.color}>{DEVICE_STATUS[d.status as keyof typeof DEVICE_STATUS]?.label}</Badge>
                          ) : d.conflict_job_number ? (
                            <span className="text-[10px] text-black/50">{d.conflict_job_number}</span>
                          ) : null}
                        </button>
                      </li>
                    ))}
                </ul>
              ) : (
                item.id !== line.item_id && (
                  <button
                    disabled={busy}
                    onClick={() => void swap(item.id, null)}
                    className="flex items-center gap-1 rounded-lg border-2 border-black bg-black px-3 py-1 text-xs font-bold uppercase text-white"
                  >
                    <IconSwap className="h-4 w-4" /> Swap
                  </button>
                )
              )}
            </div>
          )
        )}
        <ErrorBox error={error} />
      </div>
    </Modal>
  );
}
