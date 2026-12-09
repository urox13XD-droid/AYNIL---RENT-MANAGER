import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/** appelé chaque jour par un Cron Vercel (vercel.json) : évite la mise en veille d'un projet Supabase gratuit */
export async function GET() {
  if (!supabase) return NextResponse.json({ ok: false, reason: "Supabase not configured" });
  const { error } = await supabase.from("sites").select("id").limit(1);
  return NextResponse.json({ ok: !error });
}
