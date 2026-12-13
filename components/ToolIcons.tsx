/* Нарисованные иконки кухонных инструментов. Обводка тёмно-зелёная, заливка пастельная. */
const S = { stroke: "#1f3a32", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const MINT = "#bfe8d4";
const PEACH = "#ffd6bf";
const SKY = "#cfe3f6";
const BUTTER = "#ffeaa6";
const LILAC = "#ddd5f7";

export const TOOL_LIST: { id: string; label: string }[] = [
  { id: "stove", label: "Плита" },
  { id: "oven", label: "Духовка" },
  { id: "pan", label: "Сковорода" },
  { id: "pot", label: "Кастрюля" },
  { id: "microwave", label: "Микроволновка" },
  { id: "airfryer", label: "Аэрогриль" },
  { id: "multicooker", label: "Мультиварка" },
  { id: "blender", label: "Блендер" },
  { id: "grinder", label: "Мясорубка" },
  { id: "grater", label: "Тёрка" },
  { id: "mixer", label: "Миксер" },
  { id: "toaster", label: "Тостер" },
  { id: "steamer", label: "Пароварка" },
];

export function ToolIcon({ id }: { id: string }) {
  switch (id) {
    case "stove":
      return (
        <svg viewBox="0 0 48 48" aria-hidden>
          <rect x="6" y="10" width="36" height="30" rx="5" fill={SKY} {...S} />
          <circle cx="17" cy="21" r="5" fill="#fff" {...S} />
          <circle cx="31" cy="21" r="5" fill="#fff" {...S} />
          <circle cx="17" cy="21" r="1.5" fill="#ff9f6e" />
          <circle cx="31" cy="21" r="1.5" fill="#ff9f6e" />
          <path d="M6 31h36" {...S} />
          <circle cx="14" cy="35.5" r="1.6" fill="#1f3a32" />
          <circle cx="24" cy="35.5" r="1.6" fill="#1f3a32" />
          <circle cx="34" cy="35.5" r="1.6" fill="#1f3a32" />
        </svg>
      );
    case "oven":
      return (
        <svg viewBox="0 0 48 48" aria-hidden>
          <rect x="7" y="7" width="34" height="35" rx="5" fill={PEACH} {...S} />
          <path d="M7 15h34" {...S} />
          <circle cx="14" cy="11" r="1.6" fill="#1f3a32" />
          <circle cx="20" cy="11" r="1.6" fill="#1f3a32" />
          <rect x="12" y="20" width="24" height="16" rx="3" fill="#fff" {...S} />
          <path d="M16 24h16" {...S} strokeWidth={1.5} />
          <path d="M18 31c2-3 4 1 6-2s4 1 6-1" stroke="#ff9f6e" strokeWidth={2} fill="none" strokeLinecap="round" />
        </svg>
      );
    case "pan":
      return (
        <svg viewBox="0 0 48 48" aria-hidden>
          <circle cx="20" cy="26" r="14" fill="#e9e6dc" {...S} />
          <circle cx="20" cy="26" r="9" fill="#fff" {...S} strokeWidth={1.5} />
          <ellipse cx="20" cy="26" rx="4" ry="3.4" fill={BUTTER} />
          <circle cx="20" cy="26" r="1.6" fill="#ff9f6e" />
          <path d="M33 19l10-7" {...S} strokeWidth={4} />
        </svg>
      );
    case "pot":
      return (
        <svg viewBox="0 0 48 48" aria-hidden>
          <path d="M10 20h28v15a6 6 0 0 1-6 6H16a6 6 0 0 1-6-6z" fill={MINT} {...S} />
          <path d="M6 22h4M38 22h4" {...S} strokeWidth={3} />
          <path d="M9 18h30" {...S} />
          <path d="M20 14h8" {...S} strokeWidth={3} />
          <path d="M18 9c0-2 2-2 2-4M26 9c0-2 2-2 2-4" stroke="#9fb3ab" strokeWidth={1.6} fill="none" strokeLinecap="round" />
        </svg>
      );
    case "microwave":
      return (
        <svg viewBox="0 0 48 48" aria-hidden>
          <rect x="4" y="11" width="40" height="27" rx="4" fill={LILAC} {...S} />
          <rect x="8" y="15" width="24" height="19" rx="3" fill="#fff" {...S} />
          <path d="M36 15v19" {...S} />
          <circle cx="40" cy="19" r="1.5" fill="#1f3a32" />
          <circle cx="40" cy="25" r="1.5" fill="#1f3a32" />
          <rect x="38.5" y="29" width="3" height="4" rx="1" fill="#1f3a32" />
          <ellipse cx="20" cy="29" rx="7" ry="2" fill={BUTTER} />
        </svg>
      );
    case "airfryer":
      return (
        <svg viewBox="0 0 48 48" aria-hidden>
          <path d="M11 9h26a4 4 0 0 1 4 4v24a6 6 0 0 1-6 6H13a6 6 0 0 1-6-6V13a4 4 0 0 1 4-4z" fill={MINT} {...S} />
          <circle cx="24" cy="16" r="4" fill="#fff" {...S} />
          <path d="M24 16l2-2" {...S} strokeWidth={1.5} />
          <rect x="11" y="24" width="26" height="14" rx="4" fill="#fff" {...S} />
          <path d="M19 31h10" {...S} strokeWidth={3} />
        </svg>
      );
    case "multicooker":
      return (
        <svg viewBox="0 0 48 48" aria-hidden>
          <path d="M8 22c0-8 7-12 16-12s16 4 16 12" fill={BUTTER} {...S} />
          <path d="M7 22h34v12a8 8 0 0 1-8 8H15a8 8 0 0 1-8-8z" fill="#fff" {...S} />
          <rect x="17" y="27" width="14" height="7" rx="2" fill={SKY} {...S} strokeWidth={1.5} />
          <path d="M21 31h6" stroke="#2fa37a" strokeWidth={2} strokeLinecap="round" />
          <circle cx="24" cy="10" r="2" fill="#1f3a32" />
        </svg>
      );
    case "blender":
      return (
        <svg viewBox="0 0 48 48" aria-hidden>
          <path d="M14 6h20l-3 24H17z" fill={SKY} {...S} />
          <path d="M14 6h20" {...S} strokeWidth={3} />
          <path d="M16 18h16" stroke="#fff" strokeWidth={2} />
          <path d="M20 26l4-3 4 3" {...S} strokeWidth={1.6} />
          <path d="M14 30h20l2 12H12z" fill={PEACH} {...S} />
          <circle cx="24" cy="36" r="2.2" fill="#fff" {...S} strokeWidth={1.5} />
        </svg>
      );
    case "grinder":
      return (
        <svg viewBox="0 0 48 48" aria-hidden>
          <path d="M12 8h14l-3 8h-8z" fill={PEACH} {...S} />
          <rect x="10" y="16" width="20" height="12" rx="6" fill="#e9e6dc" {...S} />
          <path d="M30 22h6" {...S} strokeWidth={3} />
          <circle cx="38" cy="22" r="3" fill="#fff" {...S} />
          <path d="M38 19v-7h5" {...S} />
          <path d="M16 28v8h8v-8" fill="#e9e6dc" {...S} />
          <path d="M14 40h12" {...S} strokeWidth={3} />
          <path d="M8 22h2" {...S} />
          <circle cx="6" cy="22" r="1.5" fill="#e8505b" />
        </svg>
      );
    case "grater":
      return (
        <svg viewBox="0 0 48 48" aria-hidden>
          <path d="M18 10h12l6 32H12z" fill="#e9e6dc" {...S} />
          <path d="M20 10V6h8v4" {...S} />
          {[18, 24, 30, 36].map((y) =>
            [0, 1, 2].map((i) => <path key={`${y}-${i}`} d={`M${18 + i * 5 - (y - 18) / 6} ${y}h2.4`} {...S} strokeWidth={1.6} />)
          )}
          <path d="M38 34c2 1 3 3 2 5" stroke="#ffb35c" strokeWidth={2.4} fill="none" strokeLinecap="round" />
        </svg>
      );
    case "mixer":
      return (
        <svg viewBox="0 0 48 48" aria-hidden>
          <path d="M10 10h22a6 6 0 0 1 6 6v2a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4z" fill={LILAC} {...S} />
          <path d="M16 22v4M28 22v4" {...S} />
          <path d="M16 26c-4 4-4 12 0 14 4-2 4-10 0-14zM28 26c-4 4-4 12 0 14 4-2 4-10 0-14z" fill="none" {...S} strokeWidth={1.6} />
          <circle cx="16" cy="16" r="1.6" fill="#1f3a32" />
        </svg>
      );
    case "toaster":
      return (
        <svg viewBox="0 0 48 48" aria-hidden>
          <path d="M14 18c-3-6 3-9 6-6M28 18c-3-6 3-9 6-6" fill={BUTTER} {...S} />
          <rect x="14" y="11" width="8" height="10" rx="3" fill={BUTTER} {...S} />
          <rect x="27" y="11" width="8" height="10" rx="3" fill={BUTTER} {...S} />
          <rect x="6" y="18" width="36" height="22" rx="8" fill={PEACH} {...S} />
          <path d="M12 25h10M27 25h10" {...S} />
          <path d="M42 28h3" {...S} strokeWidth={3} />
        </svg>
      );
    case "steamer":
      return (
        <svg viewBox="0 0 48 48" aria-hidden>
          <path d="M18 10c0-2 2-2 2-4M24 10c0-2 2-2 2-4M30 10c0-2 2-2 2-4" stroke="#9fb3ab" strokeWidth={1.6} fill="none" strokeLinecap="round" />
          <path d="M10 14h28v8H10z" fill={MINT} {...S} />
          <path d="M10 22h28v8H10z" fill="#fff" {...S} />
          <path d="M8 30h32v6a5 5 0 0 1-5 5H13a5 5 0 0 1-5-5z" fill={SKY} {...S} />
          <path d="M15 18h2M23 18h2M31 18h2M15 26h2M23 26h2M31 26h2" {...S} strokeWidth={1.6} />
        </svg>
      );
    default:
      return <span style={{ fontSize: 30 }}>🍴</span>;
  }
}
