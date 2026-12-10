"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Logo } from "./Logo";
import { IconExpand, IconShrink } from "./icons";
import { InventoryBrowser } from "./job/InventoryBrowser";
import { useAuth } from "./AuthProvider";
import { useSites } from "@/lib/useSites";

const navBtn =
  "flex h-10 w-10 items-center justify-center rounded-lg border-[2.5px] border-black bg-white text-xl font-black shadow-comic-sm transition hover:bg-black hover:text-white active:translate-x-[1px] active:translate-y-[1px] active:shadow-none";

const NAV = [
  { href: "/", label: "Accueil" },
  { href: "/projects", label: "Projets" },
  { href: "/planning", label: "Planning" },
  { href: "/inventory", label: "Inventaire" },
  { href: "/clients", label: "Clients" },
];

/** barre latérale + zone de contenu ; masquée sur la page de connexion et les documents à imprimer */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/login" || pathname.startsWith("/print")) return <>{children}</>;
  return <Shell pathname={pathname}>{children}</Shell>;
}

function Shell({ children, pathname }: { children: React.ReactNode; pathname: string }) {
  const { profile, signOut } = useAuth();
  const router = useRouter();
  const { sites, siteId, setSiteId } = useSites();
  const active = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  // plein écran du navigateur ; la barre latérale reste affichée
  const [full, setFull] = useState(false);

  // double-clic sur un champ date : ouvre le calendrier (le simple clic reste pour taper)
  useEffect(() => {
    const h = (e: MouseEvent) => {
      const el = e.target as HTMLInputElement;
      if (el instanceof HTMLInputElement && (el.type === "date" || el.type === "datetime-local" || el.type === "time")) {
        try {
          el.showPicker();
        } catch {
          /* navigateur sans showPicker */
        }
      }
    };
    document.addEventListener("dblclick", h);
    return () => document.removeEventListener("dblclick", h);
  }, []);
  useEffect(() => {
    const h = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", h);
    return () => document.removeEventListener("fullscreenchange", h);
  }, []);
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => setFull((v) => !v));
  };

  return (
    <div className="flex min-h-screen">
      {/* navigation précédent / suivant, en haut à gauche du contenu */}
      <div className="no-print fixed left-[284px] top-4 z-40 flex items-center gap-2">
        <button onClick={() => router.back()} title="Page précédente" className={navBtn}>
          ←
        </button>
        <button onClick={() => window.history.forward()} title="Page suivante" className={navBtn}>
          →
        </button>
      </div>
      {/* plein écran, petit, en bas à droite */}
      <button
        onClick={toggleFull}
        title={full ? "Quitter le plein écran" : "Plein écran"}
        className="no-print fixed bottom-5 right-5 z-40 flex h-11 w-11 items-center justify-center rounded-lg border-[2.5px] border-black bg-white text-xl font-bold shadow-comic-sm hover:bg-black hover:text-white"
      >
        {full ? <IconShrink /> : <IconExpand />}
      </button>
      <aside className="no-print sticky top-0 flex h-screen w-64 shrink-0 flex-col border-r-[3px] border-black bg-white px-3 py-4">
        <Link href="/" className="self-center">
          <Logo subtitle="RENT MANAGER" />
        </Link>
        <nav className="mt-6 flex flex-col gap-1.5">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={`rounded-lg border-2 px-3 py-1.5 font-display text-base uppercase tracking-wide transition ${
                active(n.href) ? "border-black bg-black text-white shadow-comic-sm" : "border-transparent hover:border-black"
              }`}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        {pathname.startsWith("/jobs/") && (
          <div className="mt-5 flex flex-col border-t-2 border-black pt-3" style={{ height: "33vh", minHeight: 220 }}>
            <InventoryBrowser />
          </div>
        )}
        <div className="mt-auto flex flex-col gap-2 text-xs">
          {sites.length > 1 && (
            <select value={siteId ?? ""} onChange={(e) => setSiteId(e.target.value)} className="rounded-lg border-2 border-black px-2 py-1 font-bold">
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          )}
          {sites.length === 1 && <div className="font-bold uppercase tracking-wide text-black/50">Agence : {sites[0].name}</div>}
          <div className="font-semibold">{profile?.display_name ?? "…"}</div>
          <button onClick={signOut} className="self-start text-black/50 underline hover:text-black">
            Se déconnecter
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-6 pb-6 pt-16">{children}</main>
    </div>
  );
}
