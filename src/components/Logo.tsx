import Image from "next/image";

export function Logo({
  subtitle,
  size = "sm",
  onClick,
}: {
  subtitle?: string;
  size?: "sm" | "lg";
  onClick?: () => void;
}) {
  const content = (
    <div className="inline-flex shrink-0 flex-col select-none">
      <Image
        src="/aynil-logo.jpg"
        alt="AYNIL"
        width={960}
        height={169}
        priority
        className={`w-auto shrink-0 self-center rounded-md border-[3px] border-black ${size === "lg" ? "h-16" : "h-9"}`}
      />
      {subtitle && (
        <div
          className={`w-full rounded-sm bg-black text-center font-bold text-white ${
            size === "lg"
              ? "mt-1.5 px-2 py-1 text-xs tracking-[0.2em]"
              : "mt-1 px-1.5 py-0.5 text-[9px] tracking-[0.25em]"
          }`}
        >
          {subtitle}
        </div>
      )}
    </div>
  );

  if (!onClick) return content;

  return (
    <button
      type="button"
      onClick={onClick}
      title="Autres apps AYNIL"
      className="cursor-pointer transition-opacity hover:opacity-75"
    >
      {content}
    </button>
  );
}
