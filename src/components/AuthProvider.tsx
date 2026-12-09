"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

type Profile = { id: string; username: string; display_name: string; role: "admin" | "user" | "readonly" };
type Ctx = { session: Session | null; profile: Profile | null; signOut: () => Promise<void> };

const AuthCtx = createContext<Ctx>({ session: null, profile: null, signOut: async () => {} });
export const useAuth = () => useContext(AuthCtx);

const PUBLIC_PATHS = ["/login"];

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ready, setReady] = useState(false);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    client.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data: sub } = client.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supabase || !session) return;
    supabase
      .from("profiles")
      .select("id, username, display_name, role")
      .eq("id", session.user.id)
      .maybeSingle()
      .then(({ data }) => setProfile(data as Profile | null));
  }, [session]);

  const currentProfile = session && profile?.id === session.user.id ? profile : null;
  const isPublic = PUBLIC_PATHS.includes(pathname);
  useEffect(() => {
    if (ready && !session && !isPublic) router.replace("/login");
  }, [ready, session, isPublic, router]);

  if (!supabase) return <SetupScreen />;
  if (!ready || (!session && !isPublic)) {
    return <div className="flex flex-1 items-center justify-center text-sm text-black/50">Chargement…</div>;
  }

  return (
    <AuthCtx.Provider value={{ session, profile: currentProfile, signOut: async () => void (await supabase!.auth.signOut()) }}>
      {children}
    </AuthCtx.Provider>
  );
}

function SetupScreen() {
  return (
    <div className="mx-auto mt-24 max-w-lg rounded-xl border-[3px] border-black p-6 shadow-comic">
      <h1 className="font-display text-2xl uppercase">Mise en route</h1>
      <p className="mt-3 text-sm">
        Supabase n&apos;est pas encore configuré. Renseigner <code>NEXT_PUBLIC_SUPABASE_URL</code> et{" "}
        <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> (fichier <code>.env.local</code> en local, réglages du projet sur Vercel). Voir{" "}
        <code>docs/MISE-EN-ROUTE.md</code>.
      </p>
    </div>
  );
}
