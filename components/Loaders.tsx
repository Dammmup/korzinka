/* Свой анимированный лоадер для каждого этапа анализа. Чистый CSS, уважает prefers-reduced-motion. */
const pos = (left: string, top: string, delay: number, extra: React.CSSProperties = {}): React.CSSProperties => ({
  position: "absolute",
  left,
  top,
  animationDelay: `${delay}s`,
  ...extra,
});

export function StageArt({ stage }: { stage: number }) {
  switch (stage) {
    case 0: // скидки
      return (
        <>
          <span style={{ fontSize: 80, animation: "swing 1.6s ease-in-out infinite", transformOrigin: "50% 10%" }}>🏷️</span>
          {["%", "−20%", "%", "−15%", "%"].map((t, i) => (
            <b
              key={i}
              style={pos(`${15 + i * 16}%`, "70%", i * 0.45, {
                animation: "rise 2.2s ease-in infinite",
                color: i % 2 ? "#ff9f6e" : "#2fa37a",
                fontSize: 16 + (i % 2) * 4,
              })}
            >
              {t}
            </b>
          ))}
        </>
      );
    case 1: // рецепты
      return (
        <>
          {["🥚", "🥕", "🍅", "🧄"].map((e, i) => (
            <span key={e} style={pos(`${26 + i * 13}%`, "46%", i * 0.35, { animation: "flip 1.4s ease-in-out infinite", fontSize: 26 })}>
              {e}
            </span>
          ))}
          <span style={{ fontSize: 84, marginTop: 70 }}>🍳</span>
        </>
      );
    case 2: // корзина
      return (
        <>
          {["🥛", "🍞", "🥦", "🍗"].map((e, i) => (
            <span key={e} style={pos(`${30 + i * 10}%`, "18%", i * 0.5, { animation: "drop 2s ease-in infinite", fontSize: 26 })}>
              {e}
            </span>
          ))}
          <span style={{ fontSize: 80, animation: "roll 3s ease-in-out infinite", marginTop: 40 }}>🛒</span>
        </>
      );
    case 3: // бюджет
      return (
        <>
          <span style={{ fontSize: 86, animation: "tilt 1.8s ease-in-out infinite" }}>⚖️</span>
          {[0, 1, 2].map((i) => (
            <span key={i} style={pos(`${22 + i * 25}%`, "72%", i * 0.6, { animation: "rise 2.4s ease-in infinite", fontSize: 22 })}>
              🪙
            </span>
          ))}
        </>
      );
    default: // план
      return (
        <>
          <span style={{ fontSize: 84, display: "inline-block", animation: "page 1.6s ease-in-out infinite" }}>📅</span>
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              style={pos(["18%", "72%", "24%", "68%"][i], ["20%", "24%", "72%", "70%"][i], i * 0.4, { animation: "twinkle 1.6s ease-in-out infinite", fontSize: 20 })}
            >
              ✨
            </span>
          ))}
        </>
      );
  }
}
