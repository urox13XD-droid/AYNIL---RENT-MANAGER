"use client";

import { useEffect, useRef } from "react";
import { supabase } from "./supabase";

/**
 * Charge les données au montage, puis les recharge dès qu'un autre poste modifie une des tables écoutées.
 * Les rafales de changements sont regroupées (300 ms) pour ne recharger qu'une fois.
 */
export function useRealtime(tables: string[], onChange: () => void, key = "") {
  const cb = useRef(onChange);
  useEffect(() => {
    cb.current = onChange;
  });

  // chargement initial, puis à chaque fois que les paramètres du chargement changent
  useEffect(() => {
    onChange();
  }, [onChange]);

  const tablesKey = tables.join(",");
  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const fire = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => cb.current(), 300);
    };
    const channel = client.channel(`rt-${tablesKey}-${key}-${Math.random().toString(36).slice(2)}`);
    for (const t of tablesKey.split(",")) {
      channel.on("postgres_changes", { event: "*", schema: "public", table: t }, fire);
    }
    channel.subscribe();
    // retour sur l'onglet après une coupure réseau : on resynchronise
    const onFocus = () => fire();
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onFocus);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
      client.removeChannel(channel);
    };
  }, [tablesKey, key]);
}
