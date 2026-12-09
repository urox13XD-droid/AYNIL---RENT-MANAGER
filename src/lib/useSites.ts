"use client";

import { useEffect, useState } from "react";
import { db } from "./supabase";
import type { Site } from "./types";

const KEY = "aynil-rent-site";

/** site (agence) actif — un seul aujourd'hui, le sélecteur apparaît automatiquement dès qu'il y en a plusieurs */
export function useSites() {
  const [sites, setSites] = useState<Site[]>([]);
  const [siteId, setSiteIdState] = useState<string | null>(null);

  useEffect(() => {
    db()
      .from("sites")
      .select("*")
      .order("name")
      .then(({ data }) => {
        const list = (data ?? []) as Site[];
        setSites(list);
        const saved = typeof window !== "undefined" ? localStorage.getItem(KEY) : null;
        setSiteIdState(list.find((s) => s.id === saved)?.id ?? list[0]?.id ?? null);
      });
  }, []);

  const setSiteId = (id: string) => {
    localStorage.setItem(KEY, id);
    setSiteIdState(id);
    window.dispatchEvent(new Event("aynil-site-change"));
  };

  useEffect(() => {
    const h = () => setSiteIdState(localStorage.getItem(KEY));
    window.addEventListener("aynil-site-change", h);
    return () => window.removeEventListener("aynil-site-change", h);
  }, []);

  return { sites, siteId, setSiteId, site: sites.find((s) => s.id === siteId) ?? null };
}
