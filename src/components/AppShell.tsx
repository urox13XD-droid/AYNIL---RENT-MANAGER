"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Logo } from "./Logo";
import { useAuth } from "./AuthProvider";
import { useSites } from "@/lib/useSites";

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
  const { sites, siteId, setSiteId } = useSites();
  const active = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  // plein écran : navigateur en plein écran + barre latérale masquée (Échap pour sortir)
  const [full, setFull] = useState(false);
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
      {full && (
        <button
          onClick={toggleFull}
          title="Quitter le plein écran (Échap)"
          className="no-print fixed left-2 top-2 z-40 rounded-lg border-2 border-black bg-white px-2 py-1 text-xs font-bold uppercase shadow-comic-sm hover:bg-black hover:text-white"
        >
          ⤡ Quitter
        </button>
      )}
      <aside className={`no-print sticky top-0 h-screen w-52 shrink-0 flex-col border-r-[3px] border-black bg-white px-3 py-4 ${full ? "hidden" : "flex"}`}>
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
          <button
            onClick={toggleFull}
            className="self-start rounded-lg border-2 border-black px-2 py-1 font-bold uppercase tracking-wide hover:bg-black hover:text-white"
          >
            ⤢ Plein écran
          </button>
          <div className="font-semibold">{profile?.display_name ?? "…"}</div>
          <button onClick={signOut} className="self-start text-black/50 underline hover:text-black">
            Se déconnecter
          </button>
        </div>
      </aside>
      <main className={`min-w-0 flex-1 px-6 ${full ? "pt-12 pb-6" : "py-6"}`}>{children}</main>
    </div>
  );
}
