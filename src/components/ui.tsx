"use client";

import { useEffect } from "react";

export function Button({
  children,
  onClick,
  variant = "outline",
  title,
  disabled,
  type = "button",
  className = "",
  size = "md",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: "outline" | "solid" | "danger";
  title?: string;
  disabled?: boolean;
  type?: "button" | "submit";
  className?: string;
  size?: "sm" | "md";
}) {
  const v =
    variant === "solid"
      ? "bg-black text-white hover:bg-white hover:text-black"
      : variant === "danger"
        ? "bg-[#ffd5d2] text-black hover:bg-black hover:text-white"
        : "bg-white text-black hover:bg-black hover:text-white";
  const s = size === "sm" ? "px-2 py-1 text-[10px] border-2" : "px-3 py-1.5 text-xs border-[2.5px]";
  return (
    <button
      type={type}
      onClick={onClick}
      title={title}
      disabled={disabled}
      className={`rounded-lg border-black font-bold uppercase tracking-wide shadow-comic-sm transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:cursor-not-allowed disabled:opacity-40 ${s} ${v} ${className}`}
    >
      {children}
    </button>
  );
}

export function Badge({ color, children, className = "" }: { color: string; children: React.ReactNode; className?: string }) {
  return (
    <span
      style={{ backgroundColor: color }}
      className={`inline-block whitespace-nowrap rounded-md border-[1.5px] border-black px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-black ${className}`}
    >
      {children}
    </span>
  );
}

export const inputCls =
  "w-full rounded-lg border-2 border-black bg-white px-2.5 py-1.5 text-sm outline-none focus:shadow-comic-sm disabled:bg-black/5";

export function Field({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`flex flex-col gap-1 ${className}`}>
      <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-black/60">{label}</span>
      {children}
    </label>
  );
}

export function Card({ title, actions, children, className = "" }: { title?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border-[2.5px] border-black bg-white shadow-comic ${className}`}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-2 border-b-2 border-black px-4 py-2">
          <h2 className="font-display text-lg uppercase tracking-wide">{title}</h2>
          <div className="flex items-center gap-2">{actions}</div>
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function PageTitle({ children, sub, actions }: { children: React.ReactNode; sub?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-3xl uppercase leading-none tracking-wide">{children}</h1>
        {sub && <div className="mt-1 text-sm text-black/60">{sub}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/10 p-6 backdrop-blur-[1px]" onClick={onClose}>
      <div role="dialog" className="mt-16 w-full max-w-lg rounded-xl border-[3px] border-black bg-white shadow-comic-lg" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between border-b-2 border-black px-4 py-2">
          <h2 className="font-display text-xl uppercase tracking-wide">{title}</h2>
          <button onClick={onClose} className="text-xl font-black leading-none hover:opacity-60" aria-label="Fermer">
            ×
          </button>
        </header>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

export function ErrorBox({ error }: { error: string | null }) {
  if (!error) return null;
  return <div className="rounded-lg border-2 border-black bg-[#ffd5d2] px-3 py-2 text-sm font-semibold">{error}</div>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-lg border-2 border-dashed border-black/30 px-4 py-8 text-center text-sm text-black/50">{children}</div>;
}
