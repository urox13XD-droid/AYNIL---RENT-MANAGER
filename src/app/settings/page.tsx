"use client";

import { useCallback, useState } from "react";
import { Button, Card, ErrorBox, inputCls, PageTitle } from "@/components/ui";
import { IconTrash } from "@/components/icons";
import { db, humanError } from "@/lib/supabase";
import { useRealtime } from "@/lib/useRealtime";
import type { Bench } from "@/components/BenchPicker";

export default function SettingsPage() {
  const [benches, setBenches] = useState<Bench[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await db().from("test_benches").select("id, name, sort_order").order("sort_order").order("name");
    setBenches((data ?? []) as Bench[]);
  }, []);
  useRealtime(["test_benches"], load, "settings-benches");

  async function run(p: PromiseLike<{ error: { message?: string; code?: string } | null }>) {
    setError(null);
    const { error } = await p;
    if (error) setError(humanError(error));
    await load();
  }
  async function add() {
    const n = name.trim();
    if (!n) return;
    const next = benches.reduce((m, b) => Math.max(m, b.sort_order), 0) + 1;
    await run(db().from("test_benches").insert({ name: n, sort_order: next }));
    setName("");
  }
  async function remove(b: Bench) {
    if (!confirm(`Delete ${b.name}?`)) return;
    await run(db().from("test_benches").delete().eq("id", b.id));
  }

  return (
    <div>
      <PageTitle>Settings</PageTitle>
      <Card title="Test benches" className="max-w-md">
        <ul className="mb-3 flex flex-col gap-1">
          {benches.map((b) => (
            <li key={b.id} className="flex items-center gap-2">
              <input
                className={inputCls}
                defaultValue={b.name}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (v && v !== b.name) void run(db().from("test_benches").update({ name: v }).eq("id", b.id));
                }}
                onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              />
              <button className="rounded border-2 border-black p-1 hover:bg-black hover:text-white" onClick={() => void remove(b)} title="Delete">
                <IconTrash />
              </button>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void add()} />
          <Button variant="solid" onClick={add} disabled={!name.trim()}>
            ADD
          </Button>
        </div>
        <ErrorBox error={error} />
      </Card>
    </div>
  );
}
