"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, Empty, ErrorBox, Field, inputCls, Modal } from "@/components/ui";
import { db, humanError } from "@/lib/supabase";
import { fmtDateTime, fromLocalInput, JOB_STATUS } from "@/lib/format";
import { BenchPicker } from "@/components/BenchPicker";
import { useRealtime } from "@/lib/useRealtime";
import { useSites } from "@/lib/useSites";
import { EMPTY_PERIODS, JobPeriodsFields, periodsToRow, type Periods } from "@/components/job/JobPeriods";
import type { Client, Job, Project } from "@/lib/types";

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [project, setProject] = useState<Project | null>(null);
  const [jobs, setJobs] = useState<(Job & { job_lines: { count: number }[] })[]>([]);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    const [p, j] = await Promise.all([
      db().from("projects").select("*, clients(name)").eq("id", id).single(),
      db().from("jobs").select("*, job_lines(count)").eq("project_id", id).order("starts_at"),
    ]);
    setProject(p.data as Project);
    setJobs((j.data ?? []) as typeof jobs);
  }, [id]);

  useRealtime(["jobs", "projects"], load, id);

  async function toggleArchive() {
    if (!project) return;
    await db().from("projects").update({ archived: !project.archived }).eq("id", id);
    load();
  }

  if (!project) return <div className="text-sm text-black/50">Chargement…</div>;

  return (
    <div>
      <div className="mb-2 text-xs font-bold uppercase tracking-wide text-black/50">
        <Link href="/projects" className="hover:underline">
          Projets
        </Link>{" "}
        / {project.number}
      </div>
      <div className="mb-5 flex flex-wrap items-start gap-x-8 gap-y-4">
        <div className="min-w-[200px]">
          <h1 className="font-display text-3xl uppercase leading-none tracking-wide">{project.name}</h1>
          <div className="mt-1 text-sm text-black/60">{project.clients?.name ?? "Sans client"}</div>
        </div>
        <ProjectForm key={project.id} project={project} onSaved={load} />
        <div className="ml-auto flex gap-2 pt-3">
          <Button onClick={toggleArchive}>{project.archived ? "Désarchiver" : "Archiver"}</Button>
          <Button variant="solid" onClick={() => setOpen(true)}>
            + Nouveau job
          </Button>
        </div>
      </div>

      <Card title="Jobs">
        {jobs.length === 0 ? (
          <Empty>Aucun job</Empty>
        ) : (
          <table className="grid-table">
            <thead>
              <tr>
                <th>N°</th>
                <th>Job</th>
                <th>Statut</th>
                <th>Début</th>
                <th>Fin</th>
                <th>Lignes</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={j.id} className="clickable" onClick={() => router.push(`/jobs/${j.id}`)}>
                  <td className="font-bold">{j.number}</td>
                  <td className="font-semibold">{j.name}</td>
                  <td>
                    <Badge color={JOB_STATUS[j.status].color}>{JOB_STATUS[j.status].label}</Badge>
                  </td>
                  <td>{fmtDateTime(j.starts_at)}</td>
                  <td>{fmtDateTime(j.ends_at)}</td>
                  <td>{j.job_lines?.[0]?.count ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <NewJobModal open={open} onClose={() => setOpen(false)} projectId={id} onCreated={(jid) => router.push(`/jobs/${jid}`)} />
    </div>
  );
}

function NewJobModal({ open, onClose, projectId, onCreated }: { open: boolean; onClose: () => void; projectId: string; onCreated: (id: string) => void }) {
  const { siteId } = useSites();
  const [name, setName] = useState("");
  const [periods, setPeriods] = useState<Periods>(EMPTY_PERIODS);
  const [error, setError] = useState<string | null>(null);
  const [benches, setBenches] = useState<string[]>([]);
  const tIso = (x: string) => (x ? fromLocalInput(x) : null);

  async function create() {
    setError(null);
    if (!siteId) return setError("Aucune agence configurée.");
    const { row, error: perr } = periodsToRow(periods);
    if (perr) return setError(perr);
    const { data, error } = await db()
      .from("jobs")
      .insert({ project_id: projectId, name: name.trim(), site_id: siteId, ...row })
      .select("id")
      .single();
    if (error) return setError(humanError(error));
    if (benches.length && row.tests_start && row.tests_end) {
      const { error: berr } = await db().from("job_benches").insert(benches.map((b) => ({ job_id: data.id, bench_id: b })));
      if (berr) {
        await db().from("jobs").delete().eq("id", data.id);
        return setError(humanError(berr));
      }
    }
    onCreated(data.id);
  }

  return (
    <Modal open={open} onClose={onClose} title="Nouveau job">
      <div className="flex flex-col gap-3">
        <Field label="Nom du job">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <JobPeriodsFields value={periods} onChange={setPeriods} />
        <BenchPicker
          testsStart={tIso(periods.testsStart)}
          testsEnd={tIso(periods.testsEnd)}
          value={benches}
          onToggle={(b, on) => setBenches((v) => (on ? [...v, b] : v.filter((x) => x !== b)))}
        />
        <ErrorBox error={error} />
        <Button variant="solid" onClick={create} disabled={!name.trim() || !periods.shootStart || !periods.shootEnd}>
          Créer
        </Button>
      </div>
    </Modal>
  );
}

/** fiche du projet en ligne : nom, client, notes — enregistré à chaque modification */
function ProjectForm({ project, onSaved }: { project: Project; onSaved: () => void }) {
  const [clients, setClients] = useState<Client[]>([]);
  const [clientId, setClientId] = useState(project.client_id ?? "");
  const [newClient, setNewClient] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    db()
      .from("clients")
      .select("*")
      .order("name")
      .then(({ data }) => setClients((data ?? []) as Client[]));
  }, []);

  async function save(patch: Partial<Project>) {
    setError(null);
    const { error } = await db().from("projects").update(patch).eq("id", project.id);
    if (error) return setError(humanError(error));
    onSaved();
  }
  async function createClient() {
    const n = newClient.trim();
    if (!n) return;
    const { data, error } = await db().from("clients").insert({ name: n }).select("id").single();
    if (error) return setError(humanError(error));
    setClients((c) => [...c, { id: data.id, name: n } as Client].sort((x, y) => x.name.localeCompare(y.name)));
    setClientId(data.id);
    setNewClient("");
    void save({ client_id: data.id });
  }

  const small = "h-8 w-full rounded-lg border-2 border-black bg-white px-2 text-sm outline-none focus:shadow-comic-sm";
  const label = "mb-0.5 block text-[9px] font-bold uppercase tracking-[0.15em] text-black/50";

  return (
    <div className="grid min-w-[420px] flex-1 grid-cols-[1fr_1fr_2fr] items-start gap-2">
      <label>
        <span className={label}>Nom</span>
        <input className={small} defaultValue={project.name} onBlur={(e) => e.target.value.trim() && e.target.value !== project.name && save({ name: e.target.value.trim() })} />
      </label>
      <label>
        <span className={label}>Client</span>
        {clientId === "__new" ? (
          <input
            className={small}
            autoFocus
            value={newClient}
            onChange={(e) => setNewClient(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void createClient();
              if (e.key === "Escape") setClientId(project.client_id ?? "");
            }}
            onBlur={() => (newClient.trim() ? void createClient() : setClientId(project.client_id ?? ""))}
          />
        ) : (
          <select
            className={small}
            value={clientId}
            onChange={(e) => {
              setClientId(e.target.value);
              if (e.target.value !== "__new") void save({ client_id: e.target.value || null });
            }}
          >
            <option value="">—</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value="__new">+ Nouveau client</option>
          </select>
        )}
      </label>
      <label>
        <span className={label}>Notes</span>
        <textarea
          rows={1}
          className={`${small} h-auto min-h-8 resize-none overflow-hidden py-1 leading-5`}
          defaultValue={project.notes ?? ""}
          ref={(el) => {
            if (el) {
              el.style.height = "auto";
              el.style.height = `${el.scrollHeight + 4}px`;
            }
          }}
          onInput={(e) => {
            const el = e.currentTarget;
            el.style.height = "auto";
            el.style.height = `${el.scrollHeight + 4}px`;
          }}
          onBlur={(e) => e.target.value !== (project.notes ?? "") && save({ notes: e.target.value.trim() || null })}
        />
      </label>
      {error && <div className="col-span-3 text-xs font-bold text-red-600">{error}</div>}
    </div>
  );
}
