"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { Badge, Button, Card, Empty, ErrorBox, Field, inputCls, Modal, PageTitle } from "@/components/ui";
import { db, humanError } from "@/lib/supabase";
import { fmtDateTime, fromLocalInput, JOB_STATUS } from "@/lib/format";
import { useRealtime } from "@/lib/useRealtime";
import { useSites } from "@/lib/useSites";
import type { Job, Project } from "@/lib/types";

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

  useRealtime(["jobs"], load, id);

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
      <PageTitle
        sub={project.clients?.name ?? "Sans client"}
        actions={
          <>
            <Button onClick={toggleArchive}>{project.archived ? "Désarchiver" : "Archiver"}</Button>
            <Button variant="solid" onClick={() => setOpen(true)}>
              + Nouveau job
            </Button>
          </>
        }
      >
        {project.name}
      </PageTitle>

      <Card title="Jobs">
        {jobs.length === 0 ? (
          <Empty>Aucun job. Créer par exemple « Essais 17 oct » puis « Tournage ».</Empty>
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
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setError(null);
    if (!siteId) return setError("Aucune agence configurée.");
    const { data, error } = await db()
      .from("jobs")
      .insert({ project_id: projectId, name: name.trim(), site_id: siteId, starts_at: fromLocalInput(start), ends_at: fromLocalInput(end) })
      .select("id")
      .single();
    if (error) return setError(humanError(error));
    onCreated(data.id);
  }

  return (
    <Modal open={open} onClose={onClose} title="Nouveau job">
      <div className="flex flex-col gap-3">
        <Field label="Nom du job">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Essais 17 oct" autoFocus />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Début (prépa / départ)">
            <input className={inputCls} type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="Fin (retour)">
            <input className={inputCls} type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>
        <ErrorBox error={error} />
        <Button variant="solid" onClick={create} disabled={!name.trim() || !start || !end || end <= start}>
          Créer
        </Button>
      </div>
    </Modal>
  );
}
