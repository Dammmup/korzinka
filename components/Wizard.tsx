"use client";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ALLERGENS, DISLIKES, PANTRY_OPTIONS, PRODUCT_MAP, shortLabel } from "@/lib/catalog";
import { STORES } from "@/lib/stores";
import { DAY_SHORT, defaultPortions, planDays } from "@/lib/rules";
import { liveProblem, loadReceipts, post, tenge } from "@/lib/client";
import ReceiptSheet from "./ReceiptSheet";
import type { MealType, Profile } from "@/lib/types";
import { TOOL_LIST, ToolIcon } from "./ToolIcons";

type Patch = (p: Partial<Profile>) => void;

const MEALS: { id: MealType; label: string; emoji: string; sub: string }[] = [
  { id: "breakfast", label: "Завтрак", emoji: "🥐", sub: "утро" },
  { id: "lunch", label: "Обед", emoji: "🍲", sub: "день" },
  { id: "snack", label: "Полдник", emoji: "🍎", sub: "перекус" },
  { id: "dinner", label: "Ужин", emoji: "🍝", sub: "вечер" },
];

const DIETS = [
  { id: "home", label: "Домашнее", emoji: "🏡", sub: "как у мамы" },
  { id: "protein", label: "Больше белка", emoji: "💪", sub: "мясо, творог, бобовые" },
  { id: "pp", label: "ПП", emoji: "🥗", sub: "правильное питание" },
  { id: "vegan", label: "Веганское", emoji: "🌱", sub: "без животных продуктов" },
  { id: "soupy", label: "Водянистое", emoji: "🍜", sub: "супы и жидкие блюда" },
  { id: "fish", label: "Рыбное", emoji: "🐟", sub: "рыба и морепродукты" },
];

const STYLES = [
  { id: "quick20", label: "За 20 минут", emoji: "⏱️", sub: "быстро и без хлопот" },
  { id: "pan", label: "Только сковорода", emoji: "🍳", sub: "одна посуда" },
  { id: "delivery", label: "Как из доставки", emoji: "🛵", sub: "шаурма, паста, карри" },
  { id: "light", label: "Лёгкое и свежее", emoji: "🥒", sub: "салаты, овощи" },
];

const shortName = (key: string) => shortLabel(PRODUCT_MAP.get(key)?.name ?? key);

export const STEPS = [
  { id: "stores", mascot: "🛒", title: "Где закупаемся?", sub: "Можно выбрать несколько магазинов, я сравню цены." },
  { id: "people", mascot: "👨‍👩‍👧", title: "Кто будет есть?", sub: "Ребёнок считается как 0,6 порции, число порций можно поправить." },
  { id: "meals", mascot: "🍽️", title: "Какие приёмы пищи?", sub: "Отметьте всё, что планируем." },
  { id: "days", mascot: "📅", title: "В какие дни готовим?", sub: "В остальные дни будем есть приготовленное." },
  { id: "tools", mascot: "🔪", title: "Что есть на кухне?", sub: "Подберу рецепты только под вашу технику." },
  { id: "diet", mascot: "🥑", title: "Как вы питаетесь?", sub: "Можно несколько вариантов или ни одного." },
  { id: "style", mascot: "👩‍🍳", title: "Что вам ближе?", sub: "Подскажите, как вы любите готовить." },
  { id: "calories", mascot: "🔥", title: "Считаете калории?", sub: "Покажу калории и БЖУ в каждом блюде." },
  { id: "allergies", mascot: "🤧", title: "Есть аллергия?", sub: "Эти продукты я уберу полностью." },
  { id: "dislikes", mascot: "🙅", title: "Что не любите?", sub: "Обойду эти продукты стороной." },
  { id: "pantry", mascot: "🧺", title: "Что уже есть дома?", sub: "Это не попадёт в корзину." },
  { id: "budget", mascot: "💰", title: "Какой бюджет?", sub: "Слева отмечен минимум для такой корзины." },
] as const;

export default function Wizard({
  profile,
  setProfile,
  step,
  setStep,
  onDone,
  onExit,
}: {
  profile: Profile;
  setProfile: (p: Profile) => void;
  step: number;
  setStep: (n: number) => void;
  onDone: () => void;
  onExit: () => void;
}) {
  const [dir, setDir] = useState(1);
  const patch: Patch = (p) => setProfile({ ...profile, ...p });
  const s = STEPS[step];

  const canNext = useMemo(() => {
    switch (s.id) {
      case "stores":
        return profile.stores.length > 0;
      case "people":
        return profile.adults + profile.kids > 0;
      case "meals":
        return profile.meals.length > 0;
      case "days":
        return profile.cookDays.length > 0;
      case "tools":
        return profile.tools.length > 0;
      case "budget":
        return profile.budget > 0;
      default:
        return true;
    }
  }, [s.id, profile]);

  const go = (d: number) => {
    setDir(d);
    if (step + d < 0) return onExit();
    if (step + d >= STEPS.length) return onDone();
    setStep(step + d);
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="shell">
      <div className="topbar">
        <div className="topbar-row">
          <button className="icon-btn" onClick={() => go(-1)} aria-label="Назад">
            ←
          </button>
          <div className="progress" aria-hidden>
            <div style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
          </div>
          <span className="step-count">
            {step + 1}/{STEPS.length}
          </span>
        </div>
      </div>

      <AnimatePresence mode="wait" custom={dir} initial={false}>
        <motion.div
          key={s.id}
          className="content"
          custom={dir}
          initial={{ opacity: 0, x: dir * 40 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: dir * -40 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
        >
          <div className="mascot-row">
            <motion.span
              className="mascot"
              initial={{ scale: 0.4, rotate: -20 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: "spring", stiffness: 300, damping: 14 }}
            >
              <span className="bob">{s.mascot}</span>
            </motion.span>
            <div className="bubble">
              <h1>{s.title}</h1>
              <p>{s.sub}</p>
            </div>
          </div>
          <StepBody id={s.id} profile={profile} patch={patch} />
        </motion.div>
      </AnimatePresence>

      <div className="bottom">
        <div className="bottom-inner">
          <motion.button className="btn" disabled={!canNext} onClick={() => go(1)} whileTap={{ scale: 0.97 }}>
            {step === STEPS.length - 1 ? "Составить план ✨" : "Дальше"}
          </motion.button>
        </div>
      </div>
    </div>
  );
}

function toggle<T>(list: T[], v: T) {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

function Card({
  on,
  onClick,
  emoji,
  icon,
  title,
  sub,
  center,
}: {
  on: boolean;
  onClick: () => void;
  emoji?: string;
  icon?: React.ReactNode;
  title: string;
  sub?: string;
  center?: boolean;
}) {
  return (
    <motion.button
      type="button"
      className={`card ${on ? "on" : ""} ${center ? "center" : ""}`}
      onClick={onClick}
      whileTap={{ scale: 0.95 }}
      aria-pressed={on}
    >
      {icon ?? <span className="emoji">{emoji}</span>}
      <span className="title">{title}</span>
      {sub && <span className="sub">{sub}</span>}
      <AnimatePresence>
        {on && (
          <motion.span className="check" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}>
            ✓
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  );
}

function Chip({ on, onClick, children, no }: { on: boolean; onClick: () => void; children: React.ReactNode; no?: boolean }) {
  return (
    <motion.button type="button" className={`chip ${no ? "no" : ""} ${on ? "on" : ""}`} onClick={onClick} whileTap={{ scale: 0.92 }} aria-pressed={on}>
      {children}
    </motion.button>
  );
}

function Stepper({ value, onChange, min = 0, max = 12 }: { value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  return (
    <div className="stepper">
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} aria-label="Меньше">
        −
      </button>
      <motion.span key={value} initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
        {value}
      </motion.span>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} aria-label="Больше">
        +
      </button>
    </div>
  );
}

interface LiveInfo {
  storeId: string;
  ok: boolean;
  matched: number;
  deals: number;
  error?: string;
}

/** Выбор магазинов и честная подпись, откуда у каждого магазина цены */
function StoresStep({ p, patch }: { p: Profile; patch: Patch }) {
  const [live, setLive] = useState<LiveInfo[] | null>(null);
  const [receipts, setReceipts] = useState<Record<string, number>>({});
  const [sheet, setSheet] = useState(false);
  const countReceipts = () => {
    const m: Record<string, number> = {};
    for (const r of loadReceipts()) m[r.storeId] = (m[r.storeId] ?? 0) + 1;
    setReceipts(m);
  };
  useEffect(() => {
    countReceipts();
    fetch("/api/prices/status")
      .then((r) => r.json())
      .then((d: { live: LiveInfo[] }) => setLive(d.live ?? []))
      .catch(() => setLive([]));
  }, []);
  const sub = (id: string) => {
    const l = live?.find((x) => x.storeId === id);
    const parts: string[] = [];
    if (l?.ok && l.matched) parts.push(`цены с сайта: ${l.matched}${l.deals ? `, скидок ${l.deals}` : ""}`);
    if (receipts[id]) parts.push(`чеков: ${receipts[id]}`);
    if (parts.length) return parts.join(" · ");
    if ((id === "arbuz" || id === "galmart") && live === null) return "проверяю сайт…";
    if (l && !l.ok) return `${liveProblem(l.error)}, цены примерные`;
    return "цены примерные";
  };
  return (
    <>
      <div className="grid">
        {STORES.map((s) => (
          <Card key={s.id} on={p.stores.includes(s.id)} onClick={() => patch({ stores: toggle(p.stores, s.id) })} emoji={s.emoji} title={s.name} sub={sub(s.id)} />
        ))}
      </div>
      <div className="receipt-cta">
        <span>Для Magnum, Small и Anvar настоящие цены берутся из ваших чеков: отсканируйте QR-код с чека.</span>
        <button className="btn" onClick={() => setSheet(true)}>
          🧾 Чек
        </button>
      </div>
      <ReceiptSheet open={sheet} onClose={() => setSheet(false)} onSaved={countReceipts} defaultStore={p.stores[0]} />
    </>
  );
}

function StepBody({ id, profile: p, patch }: { id: (typeof STEPS)[number]["id"]; profile: Profile; patch: Patch }) {
  switch (id) {
    case "stores":
      return <StoresStep p={p} patch={patch} />;

    case "people": {
      const setPeople = (adults: number, kids: number) => patch({ adults, kids, portions: defaultPortions(adults, kids) });
      return (
        <div className="section">
          <div className="counter">
            <div className="label">
              <span style={{ fontSize: 28 }}>🧑</span>
              <div>
                <b>Взрослые</b>
              </div>
            </div>
            <Stepper value={p.adults} onChange={(n) => setPeople(n, p.kids)} />
          </div>
          <div className="counter">
            <div className="label">
              <span style={{ fontSize: 28 }}>🧒</span>
              <div>
                <b>Дети</b>
              </div>
            </div>
            <Stepper value={p.kids} onChange={(n) => setPeople(p.adults, n)} />
          </div>
          <div className="counter">
            <div className="label">
              <span style={{ fontSize: 28 }}>🍛</span>
              <div>
                <b>Порций за раз</b>
                <small>на один приём пищи</small>
              </div>
            </div>
            <Stepper value={p.portions} onChange={(n) => patch({ portions: n })} min={1} max={30} />
          </div>
        </div>
      );
    }

    case "meals":
      return (
        <div className="grid">
          {MEALS.map((m) => (
            <Card key={m.id} on={p.meals.includes(m.id)} onClick={() => patch({ meals: toggle(p.meals, m.id) })} emoji={m.emoji} title={m.label} sub={m.sub} />
          ))}
        </div>
      );

    case "days":
      return (
        <>
          <div className="days">
            {DAY_SHORT.map((d, i) => (
              <motion.button
                key={d}
                type="button"
                className={`day ${p.cookDays.includes(i) ? "on" : ""}`}
                whileTap={{ scale: 0.88 }}
                onClick={() => patch({ cookDays: toggle(p.cookDays, i).sort() })}
                aria-pressed={p.cookDays.includes(i)}
              >
                {d}
              </motion.button>
            ))}
          </div>
          <div className="chips" style={{ marginTop: 14 }}>
            <Chip on={false} onClick={() => patch({ cookDays: [0, 1, 2, 3, 4, 5, 6] })}>
              Каждый день
            </Chip>
            <Chip on={false} onClick={() => patch({ cookDays: [0, 2, 4] })}>
              Пн, Ср, Пт
            </Chip>
            <Chip on={false} onClick={() => patch({ cookDays: [5, 6] })}>
              Только выходные
            </Chip>
          </div>
        </>
      );

    case "tools":
      return (
        <div className="grid three">
          {TOOL_LIST.map((t) => (
            <Card key={t.id} center on={p.tools.includes(t.id)} onClick={() => patch({ tools: toggle(p.tools, t.id) })} icon={<ToolIcon id={t.id} />} title={t.label} />
          ))}
        </div>
      );

    case "diet":
      return (
        <div className="grid">
          {DIETS.map((d) => (
            <Card key={d.id} on={p.diet.includes(d.id)} onClick={() => patch({ diet: toggle(p.diet, d.id) })} emoji={d.emoji} title={d.label} sub={d.sub} />
          ))}
        </div>
      );

    case "style":
      return (
        <div className="grid">
          {STYLES.map((d) => (
            <Card key={d.id} on={p.style.includes(d.id)} onClick={() => patch({ style: toggle(p.style, d.id) })} emoji={d.emoji} title={d.label} sub={d.sub} />
          ))}
        </div>
      );

    case "calories":
      return (
        <>
          <div className="grid">
            <Card on={p.countCalories} onClick={() => patch({ countCalories: true })} emoji="📊" title="Да, считаю" sub="покажу ккал и БЖУ" />
            <Card on={!p.countCalories} onClick={() => patch({ countCalories: false })} emoji="😌" title="Нет" sub="просто вкусно" />
          </div>
          {p.countCalories && (
            <motion.div className="section" style={{ marginTop: 12 }} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
              <h3>🎯 Цель на взрослого в день</h3>
              <div className="budget-value" style={{ fontSize: 30 }}>
                {p.kcalTarget ?? 2000} ккал
              </div>
              <input
                className="range"
                type="range"
                min={1200}
                max={3500}
                step={50}
                value={p.kcalTarget ?? 2000}
                onChange={(e) => patch({ kcalTarget: Number(e.target.value) })}
                aria-label="Калории в день"
              />
            </motion.div>
          )}
        </>
      );

    case "allergies":
      return (
        <>
          <div className="chips">
            <Chip on={p.allergies.length === 0 && !p.allergyOther} onClick={() => patch({ allergies: [], allergyOther: "" })}>
              ✅ Нет аллергии
            </Chip>
            {ALLERGENS.map((a) => (
              <Chip key={a.id} no on={p.allergies.includes(a.id)} onClick={() => patch({ allergies: toggle(p.allergies, a.id) })}>
                {a.emoji} {a.label}
              </Chip>
            ))}
          </div>
          <input
            className="text-input"
            style={{ marginTop: 14 }}
            placeholder="Другое, через запятую: киви, мёд"
            value={p.allergyOther}
            onChange={(e) => patch({ allergyOther: e.target.value })}
            maxLength={200}
          />
        </>
      );

    case "dislikes":
      return (
        <>
          <div className="chips">
            {DISLIKES.map((a) => (
              <Chip key={a.id} no on={p.dislikes.includes(a.id)} onClick={() => patch({ dislikes: toggle(p.dislikes, a.id) })}>
                {a.emoji} {a.label}
              </Chip>
            ))}
          </div>
          <input
            className="text-input"
            style={{ marginTop: 14 }}
            placeholder="Ещё что-то? Например: грибы, баклажаны"
            value={p.dislikeOther}
            onChange={(e) => patch({ dislikeOther: e.target.value })}
            maxLength={200}
          />
        </>
      );

    case "pantry":
      return <PantryStep p={p} patch={patch} />;

    case "budget":
      return <BudgetStep p={p} patch={patch} />;
  }
}

const PLACES = [
  { id: "fridge", label: "Холодильник", emoji: "🧊" },
  { id: "table", label: "На столе", emoji: "🫙" },
  { id: "cellar", label: "В подвале", emoji: "🥔" },
] as const;

function PantryStep({ p, patch }: { p: Profile; patch: Patch }) {
  const [place, setPlace] = useState<(typeof PLACES)[number]["id"]>("fridge");
  const [q, setQ] = useState("");
  const list = PANTRY_OPTIONS[place].filter((k) => shortName(k).toLowerCase().includes(q.toLowerCase()));
  const selected = p.pantry[place];
  const total = p.pantry.fridge.length + p.pantry.table.length + p.pantry.cellar.length;
  return (
    <>
      <div className="toggle-row places" role="tablist">
        {PLACES.map((pl) => (
          <button key={pl.id} className={place === pl.id ? "on" : ""} onClick={() => setPlace(pl.id)} role="tab" aria-selected={place === pl.id}>
            <span className="tab-emoji">{pl.emoji}</span>
            <span>
              {pl.label}
              {p.pantry[pl.id].length > 0 && <b className="tab-count">{p.pantry[pl.id].length}</b>}
            </span>
          </button>
        ))}
      </div>
      <input className="text-input" placeholder="Найти продукт" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 12 }} />
      <AnimatePresence mode="wait">
        <motion.div key={place} className="chips" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
          {list.map((k) => (
            <Chip
              key={k}
              on={selected.includes(k)}
              onClick={() => patch({ pantry: { ...p.pantry, [place]: toggle(selected, k) } })}
            >
              {shortName(k)}
            </Chip>
          ))}
        </motion.div>
      </AnimatePresence>
      <div className="note">Отмечено продуктов: {total}. Считаю, что их хватит на всю неделю, и не кладу в корзину.</div>
    </>
  );
}

function BudgetStep({ p, patch }: { p: Profile; patch: Patch }) {
  const [min, setMin] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const days = planDays(p).length;

  useEffect(() => {
    let alive = true;
    setErr("");
    post<{ min: number }>("/api/budget/min", p)
      .then((r) => {
        if (!alive) return;
        setMin(r.min);
        if (!p.budget || p.budget < r.min) patch({ budget: Math.ceil((r.min * 1.3) / 500) * 500 });
      })
      .catch(() => alive && setErr("Не получилось посчитать минимум, проверьте интернет."));
    return () => {
      alive = false;
    };
    // пересчитываем, когда меняется период; остальные ответы уже зафиксированы
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.budgetPeriod]);

  const lo = min ?? 5000;
  const hi = Math.max(lo * 4, 20000);
  return (
    <>
      <div className="toggle-row">
        <button className={p.budgetPeriod === "days" ? "on" : ""} onClick={() => patch({ budgetPeriod: "days" })}>
          На дни готовки
        </button>
        <button className={p.budgetPeriod === "week" ? "on" : ""} onClick={() => patch({ budgetPeriod: "week" })}>
          На всю неделю
        </button>
      </div>
      <div className="section">
        <motion.div className="budget-value" key={Math.round(p.budget / 1000)} initial={{ scale: 0.94 }} animate={{ scale: 1 }}>
          {p.budget ? tenge(p.budget) : "…"}
        </motion.div>
        <div className="budget-hint">
          {days} {days === 1 ? "день" : days < 5 ? "дня" : "дней"} · {p.meals.length} приёма пищи · {p.portions} порц.
        </div>
        <input
          className="range"
          type="range"
          min={Math.round(lo * 0.7)}
          max={hi}
          step={500}
          value={p.budget || lo}
          onChange={(e) => patch({ budget: Number(e.target.value) })}
          aria-label="Бюджет"
          style={{
            background: `linear-gradient(90deg, var(--apricot-soft) 0%, var(--apricot-soft) ${((lo - lo * 0.7) / (hi - lo * 0.7)) * 100}%, var(--line) ${((lo - lo * 0.7) / (hi - lo * 0.7)) * 100}%)`,
          }}
        />
        <div className="range-scale">
          <span>{min ? `минимум ${tenge(min)}` : "считаю минимум…"}</span>
          <span>{tenge(hi)}</span>
        </div>
        {min && p.budget < min && <div className="warn">Бюджет ниже минимума. Попробую уложиться, но корзина может выйти дороже.</div>}
        {err && <div className="warn">{err}</div>}
      </div>
    </>
  );
}
