import { createClient, SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** null tant que les variables d'environnement ne sont pas configurées (l'app affiche alors l'écran de mise en route) */
export const supabase: SupabaseClient | null =
  url && anonKey ? createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true } }) : null;

/** à utiliser dans les pages : l'AuthGate garantit que supabase est configuré avant d'afficher quoi que ce soit */
export function db(): SupabaseClient {
  if (!supabase) throw new Error("Supabase non configuré");
  return supabase;
}

/** domaine technique utilisé pour transformer un nom de session en email Supabase (loris → loris@rent.aynil.app) */
export const LOGIN_DOMAIN = process.env.NEXT_PUBLIC_LOGIN_DOMAIN || "rent.aynil.app";
export const COMPANY_NAME = process.env.NEXT_PUBLIC_COMPANY_NAME || "AYNIL";

/** messages d'erreur Postgres lisibles */
export function humanError(e: { message?: string; code?: string } | null | undefined): string {
  if (!e) return "";
  const m = e.message ?? "";
  if (m.includes("reservations_no_overlap")) return "N° de série déjà réservé sur ces dates.";
  if (m.includes("Unité non disponible")) return m;
  if (m.includes("job_benches_no_overlap")) return "Test bench already booked on these dates.";
  if (m.includes("No test period")) return "Set test dates first.";
  if (e.code === "23503") return "Utilisé ailleurs, suppression impossible.";
  if (e.code === "23505") return "Existe déjà.";
  if (e.code === "42501") return "Droits insuffisants.";
  return m;
}
