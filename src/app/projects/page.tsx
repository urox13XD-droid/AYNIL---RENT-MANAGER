"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Button, Empty, ErrorBox, Field, inputCls, Modal, PageTitle } from "@/components/ui";
import { db, humanError } from "@/lib/supabase";
import { fmtDate } from "@/lib/format";
import { useRealtime } from "@/lib/useRealtime";
import type { Client, Project } from "@/lib/types";

type Row = Project & { jobs: { starts_at: string; ends_at: string }[] };

const RANGE_KEY = "aynil-rent-projects-range";

// du premier départ au dernier retour des jobs du projet
function period(p: Row) {
  if (!p.jobs?.length) return "";
  const from = p.jobs.map((j) => j.starts_at).sort()[0];
  const to = p.jobs.map((j) => j.ends_at).sort().reverse()[0];
  return `${fmtDate(from)} → ${fmtDate(to)}`;
}

export default function ProjectsPage() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [q, setQ] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [open, setOpen] = useState(false);
  // période : projets dont au moins un job tombe entre ces deux dates
  const [range, setRange] = useState<{ from: string; to: string }>(() => {
    if (typeof window === "undefined") return { from: "", to: "" };
    try {
      return { from: "", to: "", ...JSON.parse(sessionStorage.getItem(RANGE_KEY) ?? "{}") };
    } catch {
      return { from: "", to: "" };
    }
  });
  useEffect(() => sessionStorage.setItem(RANGE_KEY, JSON.stringify(range)), [range]);

  const load = useCallback(async () => {
    let query = db().from("projects").select("*, clients(name), jobs(starts_at, ends_at)").order("created_at", { ascending: false });
    if (!showArchived) query = query.eq("archived", false);
    if (q) query = query.or(`name.ilike.%${q}%,number.ilike.%${q}%`);
    if (range.from || range.to) {
      let jq = db().from("jobs").select("project_id").neq("status", "cancelled");
      if (range.to) jq = jq.lt("starts_at", new Date(`${range.to}T23:59:59`).toISOString());
      if (range.from) jq = jq.gt("ends_at", new Date(`${range.from}T00:00:00`).toISOString());
      const { data: js } = await jq.limit(5000);
      const ids = Array.from(new Set((js ?? []).map((j) => j.project_id as string)));
      if (!ids.length) return setRows([]);
      query = query.in("id", ids);
    } else query = query.limit(200);
    const { data } = await query;
    setRows((data ?? []) as Row[]);
  }, [q, showArchived, range]);

  useRealtime(["projects", "jobs"], load);

  return (
    <div>
      <PageTitle actions={<Button variant="solid" onClick={() => setOpen(true)}>+ Nouveau projet</Button>}>Projets</PageTitle>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input className={`${inputCls} max-w-sm`} placeholder="Rechercher (nom, numéro)…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide">
          Du
          <input type="date" className={`${inputCls} w-auto`} value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
          au
          <input type="date" className={`${inputCls} w-auto`} value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
          {(range.from || range.to) && (
            <button className="text-lg leading-none hover:opacity-50" onClick={() => setRange({ from: "", to: "" })}>
              ×
            </button>
          )}
        </div>
        <label className="flex items-center gap-1.5 text-xs font-semibold">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Archivés
        </label>
      </div>
      {rows.length === 0 ? (
        <Empty>Aucun projet</Empty>
      ) : (
        <table className="grid-table rounded-xl border-[2.5px] border-black shadow-comic">
          <thead>
            <tr>
              <th>N°</th>
              <th>Projet</th>
              <th>Client</th>
              <th>Jobs</th>
              <th>Période</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className="clickable" onClick={() => router.push(`/projects/${p.id}`)}>
                <td className="font-bold">{p.number}</td>
                <td className="font-semibold">{p.name}</td>
                <td>{p.clients?.name}</td>
                <td>{p.jobs?.length ?? 0}</td>
                <td className="whitespace-nowrap">{period(p)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <NewProjectModal open={open} onClose={() => setOpen(false)} onCreated={(id) => router.push(`/projects/${id}`)} />
    </div>
  );
}

function NewProjectModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const [clients, setClients] = useState<Client[]>([]);
  const [name, setName] = useState("");
  const [clientId, setClientId] = useState("");
  const [newClient, setNewClient] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) db().from("clients").select("*").order("name").then(({ data }) => setClients((data ?? []) as Client[]));
  }, [open]);

  async function create() {
    setError(null);
    let cid: string | null = clientId || null;
    if (!cid && newClient.trim()) {
      const { data, error } = await db().from("clients").insert({ name: newClient.trim() }).select("id").single();
      if (error) return setError(humanError(error));
      cid = data.id;
    }
    const { data, error } = await db().from("projects").insert({ name: name.trim(), client_id: cid }).select("id").single();
    if (error) return setError(humanError(error));
    onCreated(data.id);
  }

  return (
    <Modal open={open} onClose={onClose} title="Nouveau projet">
      <div className="flex flex-col gap-3">
        <Field label="Nom du projet">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="GAUMONT - Spider-Man" autoFocus />
        </Field>
        <Field label="Client existant">
          <select className={inputCls} value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">—</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        {!clientId && (
          <Field label="… ou nouveau client">
            <input className={inputCls} value={newClient} onChange={(e) => setNewClient(e.target.value)} placeholder="GAUMONT" />
          </Field>
        )}
        <ErrorBox error={error} />
        <Button variant="solid" onClick={create} disabled={!name.trim()}>
          Créer
        </Button>
      </div>
    </Modal>
  );
}
