"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { useCallback, useRef, useState } from "react";
import { ItemSearch } from "@/components/ItemSearch";
import { Badge, Button, Card, Empty, ErrorBox, Field, inputCls, PageTitle } from "@/components/ui";
import { db, humanError } from "@/lib/supabase";
import { categoryPath, DEVICE_STATUS, eur, fmtDate, sortedCategories } from "@/lib/format";
import { useRealtime } from "@/lib/useRealtime";
import { useSites } from "@/lib/useSites";
import type { Category, DeviceStatus, Item, Location } from "@/lib/types";

type DeviceRow = {
  id: string;
  serial_number: string;
  barcode: string | null;
  location_id: string | null;
  status: DeviceStatus;
  live_state: string;
  current_job_id: string | null;
  notes: string | null;
  purchase_date: string | null;
  purchase_price: number | null;
};
type Accessory = { id: string; child_item_id: string; quantity: number; items: { name: string } | null };
type Stock = { id: string; location_id: string | null; quantity: number };
type MaintLog = { id: string; opened_at: string; closed_at: string | null; reason: string; resolution: string | null; devices: { serial_number: string } | null };

export default function ItemPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const isAdmin = useAuth().profile?.role === "admin";
  const { siteId } = useSites();
  const [item, setItem] = useState<Item | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [devices, setDevices] = useState<DeviceRow[]>([]);
  const [accessories, setAccessories] = useState<Accessory[]>([]);
  const [stock, setStock] = useState<Stock[]>([]);
  const [logs, setLogs] = useState<MaintLog[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const dirty = useRef(false);

  const load = useCallback(async () => {
    if (!siteId) return;
    const [i, c, l, d, a, s] = await Promise.all([
      db().from("items").select("*").eq("id", id).single(),
      db().from("categories").select("*"),
      db().from("locations").select("*").eq("site_id", siteId).order("name"),
      db().from("device_now").select("*").eq("item_id", id).eq("site_id", siteId).order("serial_number"),
      db().from("item_accessories").select("id, child_item_id, quantity, items:child_item_id(name)").eq("parent_item_id", id).order("sort_order"),
      db().from("stock_levels").select("id, location_id, quantity").eq("item_id", id).eq("site_id", siteId),
    ]);
    // un rechargement (ajout de n° de série, autre poste…) ne doit pas effacer une fiche en cours de saisie
    if (!dirty.current) setItem(i.data as Item);
    setCats((c.data ?? []) as Category[]);
    setLocations((l.data ?? []) as Location[]);
    const devs = (d.data ?? []) as DeviceRow[];
    setDevices(devs);
    setAccessories((a.data ?? []) as unknown as Accessory[]);
    setStock((s.data ?? []) as Stock[]);
    if (devs.length) {
      const { data } = await db()
        .from("maintenance_logs")
        .select("id, opened_at, closed_at, reason, resolution, devices(serial_number)")
        .in("device_id", devs.map((x) => x.id))
        .order("opened_at", { ascending: false })
        .limit(50);
      setLogs((data ?? []) as unknown as MaintLog[]);
    } else setLogs([]);
  }, [id, siteId]);

  useRealtime(["devices", "reservations"], load, id);

  async function saveItem() {
    if (!item) return;
    setError(null);
    const { error } = await db()
      .from("items")
      .update({
        name: item.name,
        ref: item.ref || null,
        brand: item.brand || null,
        category_id: item.category_id || null,
        daily_rate: Number(item.daily_rate || 0),
        purchase_price: item.purchase_price === null || (item.purchase_price as unknown) === "" ? null : Number(item.purchase_price),
        notes: item.notes || null,
        archived: item.archived,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);
    if (error) return setError(humanError(error));
    dirty.current = false;
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  }

  async function removeItem() {
    if (!item || !confirm(`Supprimer définitivement « ${item.name} » (avec ses n° de série et son stock) ?`)) return;
    const { error } = await db().from("items").delete().eq("id", id);
    if (!error) return router.push("/inventory");
    if (error.code === "23503") {
      if (confirm("Article utilisé dans un job ou comme article associé : suppression impossible sans casser l'historique.\n\nL'archiver à la place ?")) {
        await db().from("items").update({ archived: true }).eq("id", id);
        router.push("/inventory");
      }
    } else setError(humanError(error));
  }

  async function run(p: PromiseLike<{ error: { message?: string; code?: string } | null }>) {
    setError(null);
    const { error } = await p;
    if (error) setError(humanError(error));
    load();
  }

  async function setDeviceStatus(d: DeviceRow, status: DeviceStatus) {
    if (status === "maintenance" || status === "hs") {
      const reason = window.prompt(`Raison (${DEVICE_STATUS[status].label}) pour ${d.serial_number} :`);
      if (reason === null) return;
      await db().from("maintenance_logs").insert({ device_id: d.id, reason: reason || DEVICE_STATUS[status].label });
    }
    if (status === "ok" && (d.status === "maintenance" || d.status === "hs")) {
      const resolution = window.prompt(`Retour en service de ${d.serial_number} — intervention réalisée :`) ?? "";
      await db().from("maintenance_logs").update({ closed_at: new Date().toISOString(), resolution }).eq("device_id", d.id).is("closed_at", null);
    }
    run(db().from("devices").update({ status }).eq("id", d.id));
  }

  async function addLocation() {
    const name = window.prompt("Nouvel emplacement (ex: Allée B - Étagère 3)");
    if (!name || !siteId) return;
    run(db().from("locations").insert({ site_id: siteId, name: name.trim() }));
  }

  if (!item) return <div className="text-sm text-black/50">Chargement…</div>;
  const set = <K extends keyof Item>(k: K, v: Item[K]) => {
    dirty.current = true;
    setItem({ ...item, [k]: v });
  };

  // le mode de suivi s'enregistre immédiatement (il change ce qu'affiche la page)
  async function setSerialized(v: boolean) {
    if (!item) return;
    const qty = stock.reduce((t, x) => t + x.quantity, 0);
    if (v && qty > 0 && !confirm(`Passer en suivi par n° de série : l'inventaire sera le nombre de n° de série saisis (au lieu de la quantité ${qty}). Continuer ?`)) return;
    setItem({ ...item, serialized: v });
    await run(db().from("items").update({ serialized: v }).eq("id", id));
  }

  return (
    <div>
      <div className="mb-2 text-xs font-bold uppercase tracking-wide text-black/50">
        <Link href="/inventory" className="hover:underline">
          Inventaire
        </Link>{" "}
        / {item.ref ?? "article"}
      </div>
      <PageTitle
        sub={item.serialized ? `${devices.filter((d) => d.status !== "sold" && d.status !== "lost").length} unités suivies par n° de série` : "Article géré en quantité"}
        actions={
          <>
            {isAdmin && (
              <Button variant="danger" onClick={removeItem}>
                Supprimer
              </Button>
            )}
            <Button variant="solid" onClick={saveItem}>
              {saved ? "Enregistré ✓" : "Enregistrer la fiche"}
            </Button>
          </>
        }
      >
        {item.name}
      </PageTitle>
      <ErrorBox error={error} />

      <div className="mt-4 grid gap-5 xl:grid-cols-2">
        <Card title="Fiche article">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Nom" className="col-span-2">
              <input className={inputCls} value={item.name} onChange={(e) => set("name", e.target.value)} />
            </Field>
            <Field label="Référence">
              <input className={inputCls} value={item.ref ?? ""} onChange={(e) => set("ref", e.target.value)} />
            </Field>
            <Field label="Marque">
              <input className={inputCls} value={item.brand ?? ""} onChange={(e) => set("brand", e.target.value)} />
            </Field>
            <Field label="Catégorie">
              <select className={inputCls} value={item.category_id ?? ""} onChange={(e) => set("category_id", e.target.value || null)}>
                <option value="">—</option>
                {sortedCategories(cats).map((c) => (
                  <option key={c.id} value={c.id}>
                    {categoryPath(cats, c.id)}
                  </option>
                ))}
              </select>
            </Field>
            <div />
            <Field label="Prix location / jour HT">
              <input className={inputCls} type="number" step="0.01" value={item.daily_rate} onChange={(e) => set("daily_rate", e.target.value as unknown as number)} />
            </Field>
            <Field label="Prix d'achat HT">
              <input
                className={inputCls}
                type="number"
                step="0.01"
                value={item.purchase_price ?? ""}
                onChange={(e) => set("purchase_price", e.target.value as unknown as number)}
              />
            </Field>
            <Field label="Notes" className="col-span-2">
              <textarea className={inputCls} rows={2} value={item.notes ?? ""} onChange={(e) => set("notes", e.target.value)} />
            </Field>
            <label className="col-span-2 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={item.serialized} onChange={(e) => setSerialized(e.target.checked)} /> Suivi par numéro de
              série (sinon : géré en quantité)
            </label>
            <label className="col-span-2 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={item.archived} onChange={(e) => set("archived", e.target.checked)} /> Archivé (n&apos;apparaît plus dans
              l&apos;inventaire ni dans la recherche)
            </label>
          </div>
        </Card>

        <Card title="Articles associés" actions={<span className="text-[10px] font-bold uppercase text-black/50">ajoutés automatiquement</span>}>
          <div className="mb-3">
            <ItemSearch
              placeholder="Associer un accessoire…"
              exclude={[id, ...accessories.map((a) => a.child_item_id)]}
              onPick={(h) => run(db().from("item_accessories").insert({ parent_item_id: id, child_item_id: h.id, quantity: 1, sort_order: accessories.length }))}
            />
          </div>
          {accessories.length === 0 ? (
            <Empty>Aucun article associé</Empty>
          ) : (
            <table className="grid-table">
              <tbody>
                {accessories.map((a) => (
                  <tr key={a.id}>
                    <td className="w-20">
                      <input
                        type="number"
                        min={1}
                        className={`${inputCls} py-0.5`}
                        defaultValue={a.quantity}
                        onBlur={(e) => run(db().from("item_accessories").update({ quantity: Number(e.target.value) || 1 }).eq("id", a.id))}
                      />
                    </td>
                    <td>
                      <Link href={`/inventory/${a.child_item_id}`} className="hover:underline">
                        {a.items?.name}
                      </Link>
                    </td>
                    <td className="w-10 text-right">
                      <button className="font-black hover:opacity-50" onClick={() => run(db().from("item_accessories").delete().eq("id", a.id))}>
                        ×
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        {item.serialized ? (
          <Card title="Numéros de série" className="xl:col-span-2" actions={<Button size="sm" onClick={addLocation}>+ Emplacement</Button>}>
            <NewDeviceForm onAdd={(serial, barcode, location_id) => siteId && run(db().from("devices").insert({ item_id: id, site_id: siteId, serial_number: serial, barcode: barcode || null, location_id }))} locations={locations} />
            {devices.length === 0 ? (
              <Empty>Aucune unité</Empty>
            ) : (
              <table className="grid-table mt-3">
                <thead>
                  <tr>
                    <th>N° de série</th>
                    <th>Code-barre</th>
                    <th>Emplacement</th>
                    <th>Où</th>
                    <th>Statut</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {devices.map((d) => (
                    <tr key={d.id} className={d.status !== "ok" ? "bg-black/[0.03]" : ""}>
                      <td className="font-bold">{d.serial_number}</td>
                      <td className="text-black/60">{d.barcode}</td>
                      <td>
                        <select
                          className="rounded border border-black/30 px-1 py-0.5 text-xs"
                          value={d.location_id ?? ""}
                          onChange={(e) => run(db().from("devices").update({ location_id: e.target.value || null }).eq("id", d.id))}
                        >
                          <option value="">—</option>
                          {locations.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <Badge color={DEVICE_STATUS[d.live_state as keyof typeof DEVICE_STATUS]?.color ?? "#eee"}>
                          {DEVICE_STATUS[d.live_state as keyof typeof DEVICE_STATUS]?.label ?? d.live_state}
                        </Badge>
                        {d.current_job_id && (
                          <Link href={`/jobs/${d.current_job_id}`} className="ml-2 text-xs underline">
                            job
                          </Link>
                        )}
                      </td>
                      <td>
                        <select
                          className="rounded border border-black/30 px-1 py-0.5 text-xs font-bold"
                          value={d.status}
                          onChange={(e) => setDeviceStatus(d, e.target.value as DeviceStatus)}
                        >
                          {(["ok", "maintenance", "hs", "lost", "sold"] as const).map((s) => (
                            <option key={s} value={s}>
                              {DEVICE_STATUS[s].label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input
                          className="w-full rounded border border-transparent px-1 py-0.5 text-xs hover:border-black/30"
                          defaultValue={d.notes ?? ""}
                          onBlur={(e) => e.target.value !== (d.notes ?? "") && run(db().from("devices").update({ notes: e.target.value || null }).eq("id", d.id))}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        ) : (
          <Card title="Stock par emplacement" actions={<Button size="sm" onClick={addLocation}>+ Emplacement</Button>}>
            <table className="grid-table">
              <thead>
                <tr>
                  <th>Emplacement</th>
                  <th className="w-28">Quantité</th>
                </tr>
              </thead>
              <tbody>
                {[{ id: null, name: "Sans emplacement" } as { id: string | null; name: string }, ...locations].map((l) => {
                  const row = stock.find((s) => s.location_id === l.id);
                  return (
                    <tr key={l.id ?? "none"}>
                      <td>{l.name}</td>
                      <td>
                        <input
                          type="number"
                          min={0}
                          className={`${inputCls} py-0.5`}
                          defaultValue={row?.quantity ?? 0}
                          onBlur={(e) => {
                            const quantity = Math.max(0, Number(e.target.value) || 0);
                            if (row) run(db().from("stock_levels").update({ quantity }).eq("id", row.id));
                            else if (quantity > 0 && siteId) run(db().from("stock_levels").insert({ item_id: id, site_id: siteId, location_id: l.id, quantity }));
                          }}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="mt-2 text-sm font-bold">Total : {stock.reduce((s, x) => s + x.quantity, 0)}</div>
          </Card>
        )}

        {item.serialized && (
          <Card title="Historique maintenance" className="xl:col-span-2">
            {logs.length === 0 ? (
              <Empty>Aucune intervention</Empty>
            ) : (
              <table className="grid-table">
                <thead>
                  <tr>
                    <th>N° série</th>
                    <th>Ouvert</th>
                    <th>Fermé</th>
                    <th>Raison</th>
                    <th>Intervention</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="font-bold">{l.devices?.serial_number}</td>
                      <td>{fmtDate(l.opened_at)}</td>
                      <td>{l.closed_at ? fmtDate(l.closed_at) : <Badge color="#f8e6a0">En cours</Badge>}</td>
                      <td>{l.reason}</td>
                      <td>{l.resolution}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        )}
      </div>
      <div className="mt-4 text-xs text-black/40">Valeur d&apos;achat du parc pour cet article : {eur(devices.reduce((s, d) => s + Number(d.purchase_price ?? item.purchase_price ?? 0), 0))}</div>
    </div>
  );
}

function NewDeviceForm({ onAdd, locations }: { onAdd: (serial: string, barcode: string, location: string | null) => void; locations: Location[] }) {
  const [serial, setSerial] = useState("");
  const [barcode, setBarcode] = useState("");
  const [loc, setLoc] = useState("");
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!serial.trim()) return;
        onAdd(serial.trim(), barcode.trim(), loc || null);
        setSerial("");
        setBarcode("");
      }}
    >
      <Field label="Nouveau n° de série">
        <input className={inputCls} value={serial} onChange={(e) => setSerial(e.target.value)} />
      </Field>
      <Field label="Code-barre">
        <input className={inputCls} value={barcode} onChange={(e) => setBarcode(e.target.value)} />
      </Field>
      <Field label="Emplacement">
        <select className={inputCls} value={loc} onChange={(e) => setLoc(e.target.value)}>
          <option value="">—</option>
          {locations.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </Field>
      <Button type="submit" disabled={!serial.trim()}>
        + Ajouter
      </Button>
    </form>
  );
}
