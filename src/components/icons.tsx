// icônes au trait (style uniforme, 24×24, épaisseur 2)
type P = { className?: string };
const base = (path: React.ReactNode, className = "h-5 w-5") => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
    {path}
  </svg>
);
export const IconCopy = ({ className }: P) =>
  base(
    <>
      <rect x="8" y="8" width="13" height="13" rx="2" />
      <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" />
    </>,
    className,
  );
export const IconPaste = ({ className }: P) =>
  base(
    <>
      <rect x="8" y="2" width="8" height="4" rx="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="M9 14h6M12 11v6" />
    </>,
    className,
  );
export const IconLine = ({ className }: P) =>
  base(
    <>
      <path d="M4 6h16M4 12h10M4 18h7" />
      <path d="M18 15v6M15 18h6" />
    </>,
    className,
  );
export const IconGroup = ({ className }: P) =>
  base(
    <>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <path d="M12 11v6M9 14h6" />
    </>,
    className,
  );
export const IconTrash = ({ className }: P) =>
  base(
    <>
      <path d="M3 6h18M8 6V4h8v2M6 6l1 14a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-14" />
      <path d="M10 11v6M14 11v6" />
    </>,
    className,
  );
export const IconUndo = ({ className }: P) =>
  base(
    <>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h11a5 5 0 0 1 0 10h-4" />
    </>,
    className,
  );
export const IconExpand = ({ className }: P) => base(<path d="M8 3H3v5M16 3h5v5M21 16v5h-5M3 16v5h5" />, className);
export const IconShrink = ({ className }: P) => base(<path d="M3 8h5V3M21 8h-5V3M16 21v-5h5M8 21v-5H3" />, className);
// retour partiel : flèche qui rentre dans la caisse
export const IconReturn = ({ className }: P) =>
  base(
    <>
      <path d="M4 13v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6" />
      <path d="M12 3v11M8 10l4 4 4-4" />
    </>,
    className,
  );
// échange : deux flèches courbes opposées (sens inversé)
export const IconSwap = ({ className }: P) =>
  base(
    <>
      <path d="M20 9a8 8 0 0 0-14.3-3.3L4 8" />
      <path d="M4 3v5h5" />
      <path d="M4 15a8 8 0 0 0 14.3 3.3L20 16" />
      <path d="M20 21v-5h-5" />
    </>,
    className,
  );
