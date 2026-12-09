"use client";

import { useCallback, useState } from "react";
import { Button, Empty, ErrorBox, Field, inputCls, Modal, PageTitle } from "@/components/ui";
import { db, humanError } from "@/lib/supabase";
import { useRealtime } from "@/lib/useRealtime";
import type { Client } from "@/lib/types";

const EMPTY = { name: "", contact: "", email: "", phone: "", address: "" };

export default function ClientsPage() {
  const [rows, setRows] = useState<Client[]>([]);
  const [edit, setEdit] = useState<(typeof EMPTY & { id?: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await db().from("clients").select("*").order("name");
    setRows((data ?? []) as Client[]);
  }, []);
  useRealtime(["clients"], load);

  async function save() {
    if (!edit) return;
    setError(null);
    const { id, ...values } = edit;
    const { error } = id ? await db().from("clients").update(values).eq("id", id) : await db().from("clients").insert(values);
    if (error) return setError(humanError(error));
    setEdit(null);
    load();
  }

  return (
    <div>
      <PageTitle actions={<Button variant="solid" onClick={() => setEdit({ ...EMPTY })}>+ Nouveau client</Button>}>Clients</PageTitle>
      {rows.length === 0 ? (
        <Empty>Aucun client</Empty>
      ) : (
        <table className="grid-table rounded-xl border-[2.5px] border-black shadow-comic">
          <thead>
            <tr>
              <th>Nom</th>
              <th>Contact</th>
              <th>Email</th>
              <th>Téléphone</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr
                key={c.id}
                className="clickable"
                onClick={() =>
                  setEdit({ id: c.id, name: c.name, contact: c.contact ?? "", email: c.email ?? "", phone: c.phone ?? "", address: c.address ?? "" })
                }
              >
                <td className="font-semibold">{c.name}</td>
                <td>{c.contact}</td>
                <td>{c.email}</td>
                <td>{c.phone}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Client" : "Nouveau client"}>
        {edit && (
          <div className="flex flex-col gap-3">
            {(["name", "contact", "email", "phone", "address"] as const).map((k) => (
              <Field key={k} label={{ name: "Nom", contact: "Contact", email: "Email", phone: "Téléphone", address: "Adresse" }[k]}>
                <input className={inputCls} value={edit[k]} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} />
              </Field>
            ))}
            <ErrorBox error={error} />
            <Button variant="solid" onClick={save} disabled={!edit.name.trim()}>
              Enregistrer
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
}
