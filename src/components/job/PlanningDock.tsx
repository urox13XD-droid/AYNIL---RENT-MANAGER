"use client";

import { useEffect, useRef, useState } from "react";

const KEY = "aynil-rent-dock-height";
const MIN = 34; // bandeau replié
const DEFAULT = 260;

/** panneau fixé en bas de l'écran : on tire le bord haut pour l'agrandir, il reste toujours au moins un bandeau */
export function PlanningDock({ children }: { children: React.ReactNode }) {
  const [h, setH] = useState(() => (typeof window !== "undefined" && Number(localStorage.getItem(KEY))) || DEFAULT);
  const [open, setOpen] = useState(true);
  const drag = useRef<{ y: number; h: number } | null>(null);

  useEffect(() => {
    const move = (e: MouseEvent) => {
      if (!drag.current) return;
      const nh = Math.min(window.innerHeight - 120, Math.max(MIN + 40, drag.current.h + (drag.current.y - e.clientY)));
      setH(nh);
      localStorage.setItem(KEY, String(Math.round(nh)));
    };
    const up = () => {
      drag.current = null;
      document.body.style.userSelect = "";
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, []);

  const height = open ? h : MIN;

  return (
    <>
      {/* réserve la place sous la liste pour que le panneau ne cache rien */}
      <div style={{ height: height + 16 }} />
      <div className="no-print fixed bottom-0 left-64 right-0 z-30 flex flex-col border-t-[3px] border-black bg-white shadow-[0_-4px_0_0_rgba(0,0,0,0.08)]" style={{ height }}>
        <div
          className="flex h-[30px] shrink-0 cursor-ns-resize items-center gap-3 border-b border-black/15 px-4 pr-20"
          onMouseDown={(e) => {
            if ((e.target as HTMLElement).closest("button")) return;
            drag.current = { y: e.clientY, h: open ? h : MIN };
            if (!open) setOpen(true);
            document.body.style.userSelect = "none";
          }}
          title="Tirer pour redimensionner"
        >
          <span className="mx-auto h-1 w-12 rounded-full bg-black/25" />
          <span className="absolute left-4 font-display text-sm uppercase tracking-wide">Planning de l&apos;article</span>
          <button onClick={() => setOpen(!open)} className="absolute right-20 rounded border-2 border-black px-2 text-xs font-black" title={open ? "Replier" : "Déplier"}>
            {open ? "▼" : "▲"}
          </button>
        </div>
        {open && <div className="min-h-0 flex-1 overflow-auto px-4 py-2">{children}</div>}
      </div>
    </>
  );
}
