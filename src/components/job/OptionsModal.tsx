"use client";

import { useState } from "react";
import { Button, Modal } from "@/components/ui";

export type OptionRow = { item_id: string; name: string; quantity: number };

/** articles proposés à l'ajout d'un article (cartes, hotswap…) : quantités modifiables, 0 = non ajouté */
export function OptionsModal({
  title,
  options,
  onClose,
  onConfirm,
}: {
  title: string;
  options: OptionRow[];
  onClose: () => void;
  onConfirm: (rows: OptionRow[]) => void;
}) {
  const [qty, setQty] = useState<number[]>(() => options.map((o) => o.quantity));
  return (
    <Modal open onClose={onClose} title={title}>
      <ul className="flex flex-col gap-2">
        {options.map((o, i) => (
          <li key={o.item_id} className="flex items-center gap-3">
            <input
              type="number"
              min={0}
              value={qty[i]}
              onChange={(e) => setQty(qty.map((q, k) => (k === i ? Math.max(0, Number(e.target.value) || 0) : q)))}
              className={`w-16 rounded-lg border-2 border-black px-2 py-1 text-sm ${qty[i] > 0 ? "bg-[#baf3db]" : ""}`}
              autoFocus={i === 0}
            />
            <span className={`text-sm ${qty[i] > 0 ? "font-semibold" : "text-black/50"}`}>{o.name}</span>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onClose}>Aucun</Button>
        <Button variant="solid" onClick={() => onConfirm(options.map((o, i) => ({ ...o, quantity: qty[i] })).filter((o) => o.quantity > 0))}>
          Ajouter
        </Button>
      </div>
    </Modal>
  );
}
