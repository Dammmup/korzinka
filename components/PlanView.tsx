"use client";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { PRODUCT_MAP, shortLabel } from "@/lib/catalog";
import { storeById } from "@/lib/stores";
import { DAY_FULL, DAY_SHORT, MEAL_LABEL, MEAL_ORDER } from "@/lib/rules";
import { load, save, tenge } from "@/lib/client";
import type { Plan, Recipe } from "@/lib/types";

const fmtQty = (qty: number, unit: string) => {
  if (unit === "pcs") return `${Math.round(qty * 10) / 10} шт`;
  if (qty >= 1000) return `${Math.round(qty / 100) / 10} ${unit === "g" ? "кг" : "л"}`;
  return `${Math.round(qty)} ${unit === "g" ? "г" : "мл"}`;
};

export default function PlanView({ plan, onNew }: { plan: Plan; onNew: () => void }) {
  const days = useMemo(() => [...new Set(plan.slots.map((s) => s.day))].sort((a, b) => a - b), [plan]);
  const [tab, setTab] = useState<number | "basket">(days[0] ?? "basket");
  const [open, setOpen] = useState<string | null>(null);
  const gotKey = `korzinka-got-${plan.id}`;
  const [got, setGot] = useState<string[]>([]);
  useEffect(() => setGot(load<string[]>(gotKey, [])), [gotKey]);
  const toggleGot = (k: string) => {
    const next = got.includes(k) ? got.filter((x) => x !== k) : [...got, k];
    setGot(next);
    save(gotKey, next);
  };

  const recipes = useMemo(() => new Map(plan.recipes.map((r) => [r.id, r])), [plan]);
  const p = plan.profile;
  const kcalPerDay = useMemo(() => {
    if (!days.length) return 0;
    const total = plan.slots.reduce((a, s) => a + (recipes.get(s.recipeId)?.kcal ?? 0), 0);
    return Math.round(total / days.length);
  }, [plan, recipes, days]);

  const missing = p.meals.filter((m) => !plan.slots.some((s) => s.meal === m));

  const share = async () => {
    const url = `${location.origin}/plan/${plan.id}`;
    try {
      if (navigator.share) await navigator.share({ title: "План питания", url });
      else await navigator.clipboard.writeText(url);
    } catch {
      /* пользователь закрыл окно */
    }
  };

  const byStore = useMemo(() => {
    const m = new Map<string, typeof plan.basket.lines>();
    for (const l of plan.basket.lines) m.set(l.storeId, [...(m.get(l.storeId) ?? []), l]);
    return [...m.entries()];
  }, [plan]);

  return (
    <div className="shell">
      <div className="topbar">
        <div className="topbar-row">
          <button className="icon-btn" onClick={onNew} aria-label="Новый план">
            ←
          </button>
          <b style={{ flex: 1, fontSize: 18 }}>Ваш план {plan.aiUsed ? "✨" : ""}</b>
          <button className="icon-btn" onClick={share} aria-label="Поделиться">
            ↗
          </button>
        </div>
      </div>

      <div className="content">
        <motion.div className="summary" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <div className={`stat ${plan.budget.ok ? "ok" : "bad"}`}>
            <small>Корзина</small>
            <b>{tenge(plan.basket.total)}</b>
          </div>
          <div className="stat">
            <small>Бюджет</small>
            <b>{tenge(plan.budget.limit)}</b>
          </div>
          <div className="stat">
            <small>Экономия на скидках</small>
            <b>{tenge(plan.basket.savings)}</b>
          </div>
          <div className="stat">
            <small>{p.countCalories ? "Ккал в день на взрослого" : "Блюд в плане"}</small>
            <b>{p.countCalories ? kcalPerDay : plan.recipes.length}</b>
          </div>
        </motion.div>

        {missing.length > 0 && (
          <div className="warn" style={{ marginBottom: 12 }}>
            Для приёма пищи «{missing.map((m) => MEAL_LABEL[m]).join("», «")}» не нашлось блюд под ваши ограничения и технику. С ключом Groq я смогу придумать их сам.
          </div>
        )}

        {!plan.budget.ok && (
          <div className="warn" style={{ marginBottom: 12 }}>
            Корзина дороже бюджета на {tenge(plan.basket.total - plan.budget.limit)}. Можно отметить больше продуктов дома или убрать один приём пищи.
          </div>
        )}

        <div className="tabs" role="tablist">
          {days.map((d) => (
            <button key={d} className={`tab ${tab === d ? "on" : ""}`} onClick={() => setTab(d)} role="tab" aria-selected={tab === d}>
              {DAY_SHORT[d]}
              {p.cookDays.includes(d) ? " 🔥" : ""}
            </button>
          ))}
          <button className={`tab ${tab === "basket" ? "on" : ""}`} onClick={() => setTab("basket")} role="tab" aria-selected={tab === "basket"}>
            🛒 Корзина
          </button>
        </div>

        <AnimatePresence mode="wait">
          <motion.div key={String(tab)} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
            {tab === "basket" ? (
              <>
                {byStore.map(([sid, lines]) => (
                  <div className="section" key={sid}>
                    <h3>
                      {storeById(sid)?.emoji} {storeById(sid)?.name ?? sid}
                      <span style={{ marginLeft: "auto", fontWeight: 800 }}>{tenge(plan.basket.byStore[sid] ?? 0)}</span>
                    </h3>
                    {lines.map((l) => (
                      <label key={l.key} className={`line ${got.includes(l.key) ? "got" : ""}`}>
                        <span style={{ display: "flex", alignItems: "flex-start" }}>
                          <input type="checkbox" checked={got.includes(l.key)} onChange={() => toggleGot(l.key)} />
                          <span>
                            {l.name}
                            <small>
                              {l.packs} уп. · нужно {fmtQty(l.need, l.unit)}
                              {l.deal ? " · 🏷️ скидка" : ""}
                            </small>
                          </span>
                        </span>
                        <span className="price">
                          {tenge(l.total)}
                          {l.oldPrice && l.oldPrice > l.unitPrice && <span className="old">{tenge(l.oldPrice * l.packs)}</span>}
                        </span>
                      </label>
                    ))}
                  </div>
                ))}
                {plan.basket.fromPantry.length > 0 && (
                  <div className="section">
                    <h3>🧺 Берём из дома</h3>
                    <div className="chips">
                      {plan.basket.fromPantry.map((x) => (
                        <span className="chip" key={x.key}>
                          {shortLabel(x.name)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {plan.budget.changes.length > 0 && (
                  <div className="section">
                    <h3>⚖️ Что я поменял ради бюджета</h3>
                    {plan.budget.changes.map((c) => (
                      <div className="line" key={c}>
                        {c}
                      </div>
                    ))}
                  </div>
                )}
                <div className="note">{plan.pricesNote}</div>
              </>
            ) : (
              <DayView plan={plan} day={tab} recipes={recipes} open={open} setOpen={setOpen} />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="bottom">
        <div className="bottom-inner">
          <button className="btn ghost" onClick={onNew}>
            Составить новый план
          </button>
        </div>
      </div>
    </div>
  );
}

function DayView({
  plan,
  day,
  recipes,
  open,
  setOpen,
}: {
  plan: Plan;
  day: number;
  recipes: Map<string, Recipe>;
  open: string | null;
  setOpen: (s: string | null) => void;
}) {
  const p = plan.profile;
  const slots = plan.slots.filter((s) => s.day === day).sort((a, b) => MEAL_ORDER.indexOf(a.meal) - MEAL_ORDER.indexOf(b.meal));
  return (
    <>
      <h2 style={{ fontSize: 18, margin: "4px 0 10px" }}>
        {DAY_FULL[day]} {p.cookDays.includes(day) ? "· готовим" : "· отдыхаем от плиты"}
      </h2>
      {slots.map((s, i) => {
        const r = recipes.get(s.recipeId);
        if (!r) return null;
        const id = `${s.day}-${s.meal}`;
        const isOpen = open === id;
        return (
          <motion.div key={id} className="meal" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }}>
            <button type="button" onClick={() => setOpen(isOpen ? null : id)} style={{ all: "unset", display: "block", width: "100%", cursor: "pointer" }} aria-expanded={isOpen}>
              <div className="meal-head">
                <span className="meal-emoji">{r.emoji}</span>
                <div style={{ flex: 1 }}>
                  <small>{MEAL_LABEL[s.meal]}</small>
                  <b>{r.title}</b>
                  <span className="tag">⏱ {r.minutes} мин</span>
                  {p.countCalories && <span className="tag">{r.kcal} ккал</span>}
                  {!s.cooked && <span className="tag left">приготовлено в {DAY_SHORT[s.cookedOn]}</span>}
                  {r.ai && <span className="tag ai">ИИ</span>}
                </div>
                <span style={{ color: "var(--muted)" }}>{isOpen ? "▴" : "▾"}</span>
              </div>
            </button>
            <AnimatePresence>
              {isOpen && (
                <motion.div className="meal-body" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: "hidden" }}>
                  {p.countCalories && (
                    <div style={{ marginBottom: 6 }}>
                      Б {r.protein} · Ж {r.fat} · У {r.carbs} г на порцию
                    </div>
                  )}
                  <b>На {p.portions} порц.:</b>
                  <ul>
                    {r.ingredients.map((ing) => {
                      const prod = PRODUCT_MAP.get(ing.key);
                      return (
                        <li key={ing.key}>
                          {(prod ? shortLabel(prod.name) : undefined) ?? ing.key} — {fmtQty(ing.qty * p.portions, prod?.unit ?? "g")}
                        </li>
                      );
                    })}
                  </ul>
                  {r.steps.length > 0 && (
                    <ol>
                      {r.steps.map((st, j) => (
                        <li key={j}>{st}</li>
                      ))}
                    </ol>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        );
      })}
    </>
  );
}
