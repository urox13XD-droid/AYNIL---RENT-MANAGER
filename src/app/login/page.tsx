"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/Logo";
import { Button, ErrorBox, Field, inputCls } from "@/components/ui";
import { db, LOGIN_DOMAIN } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    // nom de session → email technique (un vrai email fonctionne aussi)
    const email = user.includes("@") ? user.trim() : `${user.trim().toLowerCase()}@${LOGIN_DOMAIN}`;
    const { error } = await db().auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) setError("Nom de session ou mot de passe incorrect.");
    else router.replace("/");
  }

  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <form onSubmit={submit} className="flex w-full max-w-sm flex-col gap-4 rounded-xl border-[3px] border-black p-6 shadow-comic-lg">
        <div className="self-center">
          <Logo subtitle="RENT MANAGER" size="lg" />
        </div>
        <Field label="Nom de session">
          <input className={inputCls} value={user} onChange={(e) => setUser(e.target.value)} autoFocus autoComplete="username" />
        </Field>
        <Field label="Mot de passe">
          <input className={inputCls} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </Field>
        <ErrorBox error={error} />
        <Button type="submit" variant="solid" disabled={busy || !user || !password}>
          {busy ? "Connexion…" : "Se connecter"}
        </Button>
      </form>
    </div>
  );
}
