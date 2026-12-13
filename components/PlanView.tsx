"use client";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { PRODUCT_MAP, shortLabel } from "@/lib/catalog";
import { storeById } from "@/lib/stores";
import { DAY_FULL, DAY_SHORT, MEAL_LABEL, MEAL_ORDER } from "@/lib/rules";
import { load, post, save, savePlan, tenge } from "@/lib/client";
import ReceiptSheet from "./ReceiptSheet";
import type { Basket, BasketLine, Plan, Recipe } from "@/lib/types";

const fmtQty = (qty: number, unit: string) => {
  if (unit === "pcs") return `${Math.round(qty * 10) / 10} шт`;
  if (qty >= 1000) return `${Math.round(qty / 100) / 10} ${unit === "g" ? "кг" : "л"}`;
  return `${Math.round(qty)} ${unit === "g" ? "г" : "мл"}`;
};

const fmtDay = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "short" }) : "");

/** Откуда цена: с сайта магазина сегодня, из чека или примерная по справочнику */
export function PriceBadge({ line }: { line: BasketLine }) {
  if (line.priceSource === "live") return <span className="src live">с сайта{line.priceDate ? ` ${fmtDay(line.priceDate)}` : ""}</span>;
  if (line.priceSource === "receipt") return <span className="src receipt">🧾 чек {fmtDay(line.priceDate)}</span>;
  if (line.priceSource === "estimate") return <span className="src estimate">примерно</span>;
  return <span className="src live">из базы</span>;
}
const isReal = (l: BasketLine) => l.priceSource !== "estimate";

export default function PlanView({ plan: initial, onNew }: { plan: Plan; onNew: () => void }) {
  const [plan, setPlan] = useState(initial);
  useEffect(() => setPlan(initial), [initial]);
  const [sheet, setSheet] = useState(false);
  const [bot, setBot] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/telegram/info")
      .then((r) => r.json())
      .then((d: { enabled?: boolean; username?: string }) => setBot(d.enabled && d.username ? d.username : null))
      .catch(() => {});
  }, []);
  const [recalc, setRecalc] = useState("");
  const recalcPrices = async () => {
    setRecalc("Пересчитываю корзину…");
    try {
      const r = await post<{ basket: Basket; note: string }>("/api/basket", { profile: plan.profile, slots: plan.slots, recipes: plan.recipes });
      const next: Plan = {
        ...plan,
        basket: r.basket,
        pricesNote: r.note,
        budget: { ...plan.budget, total: r.basket.total, ok: r.basket.total <= plan.budget.limit },
      };
      setPlan(next);
      savePlan(next);
      const real = r.basket.lines.filter(isReal).length;
      setRecalc(`Пересчитал: ${real} из ${r.basket.lines.length} цен теперь настоящие.`);
    } catch (e) {
      setRecalc(`Не получилось пересчитать: ${(e as Error).message}`);
    }
  };
  const days = useMemo(() => [...new Set(plan.slots.map((s) => s.day))].sort((a, b) => a - b), [plan]);
  const [tab, setTab] = useState<number | "basket">("basket");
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

  const lineByKey = useMemo(() => new Map(plan.basket.lines.map((l) => [l.key, l])), [plan]);
  const pantryKeys = useMemo(() => new Set(plan.basket.fromPantry.map((x) => x.key)), [plan]);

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

        {bot && plan.id && (
          <a className="btn ghost small tg-btn" href={`https://t.me/${bot}?start=${plan.id}`} target="_blank" rel="noopener noreferrer">
            ✈️ Отправить в Telegram
          </a>
        )}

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

        <WhereToBuy plan={plan} onOpen={() => setTab("basket")} onReceipt={() => setSheet(true)} recalc={recalc} />
        <ReceiptSheet open={sheet} onClose={() => setSheet(false)} onSaved={recalcPrices} defaultStore={Object.keys(plan.basket.byStore)[0]} />

        <div className="tabs" role="tablist">
          <button className={`tab ${tab === "basket" ? "on" : ""}`} onClick={() => setTab("basket")} role="tab" aria-selected={tab === "basket"}>
            🛒 Покупки
          </button>
          {days.map((d) => (
            <button key={d} className={`tab ${tab === d ? "on" : ""}`} onClick={() => setTab(d)} role="tab" aria-selected={tab === d}>
              {DAY_SHORT[d]}
              {p.cookDays.includes(d) ? " 🔥" : ""}
            </button>
          ))}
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
                              {l.packs} × {tenge(l.unitPrice)} за {fmtQty(l.packSize, l.unit)} · нужно {fmtQty(l.need, l.unit)}
                              {l.deal ? " · 🏷️ скидка" : ""}
                              <PriceBadge line={l} />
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
              <DayView plan={plan} day={tab} recipes={recipes} open={open} setOpen={setOpen} lineByKey={lineByKey} pantryKeys={pantryKeys} />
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
  lineByKey,
  pantryKeys,
}: {
  plan: Plan;
  day: number;
  recipes: Map<string, Recipe>;
  open: string | null;
  setOpen: (s: string | null) => void;
  lineByKey: Map<string, BasketLine>;
  pantryKeys: Set<string>;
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
        const cost = dishCost(r, p.portions, lineByKey);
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
                  {s.cooked && cost > 0 && <span className="tag money">≈ {tenge(cost)}</span>}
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
                      const line = lineByKey.get(ing.key);
                      const store = line ? storeById(line.storeId) : undefined;
                      const qty = ing.qty * p.portions;
                      return (
                        <li key={ing.key} className="ing">
                          <span>
                            {(prod ? shortLabel(prod.name) : undefined) ?? ing.key} — {fmtQty(qty, prod?.unit ?? "g")}
                          </span>
                          <span className="ing-src">
                            {line ? (
                              <>
                                {isReal(line) ? "" : "≈ "}
                                {tenge(ingCost(line, qty))} · {store?.emoji} {store?.name ?? line.storeId}
                                {line.priceSource === "receipt" ? " 🧾" : line.priceSource === "live" ? " ✓" : ""}
                              </>
                            ) : pantryKeys.has(ing.key) ? (
                              "🧺 из дома"
                            ) : null}
                          </span>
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

/** примерная стоимость того количества, что уходит в блюдо (а не всей упаковки) */
function ingCost(line: BasketLine, qty: number) {
  if (!line.packSize) return 0;
  return Math.max(1, Math.round((line.unitPrice / line.packSize) * qty));
}

function dishCost(r: Recipe, portions: number, lineByKey: Map<string, BasketLine>) {
  return r.ingredients.reduce((a, ing) => {
    const line = lineByKey.get(ing.key);
    return line ? a + ingCost(line, ing.qty * portions) : a;
  }, 0);
}

function WhereToBuy({ plan, onOpen, onReceipt, recalc }: { plan: Plan; onOpen: () => void; onReceipt: () => void; recalc: string }) {
  const b = plan.basket;
  const chosen = plan.profile.stores.length ? plan.profile.stores : Object.keys(b.byStore);
  const used = Object.entries(b.byStore)
    .filter(([, t]) => t > 0)
    .sort((x, y) => y[1] - x[1]);
  const count = (sid: string) => b.lines.filter((l) => l.storeId === sid).length;
  const realCount = (sid: string) => b.lines.filter((l) => l.storeId === sid && isReal(l)).length;
  const allReal = b.lines.filter(isReal).length;
  const compare = (b.compare ?? []).filter((c) => chosen.includes(c.storeId));
  const name = (sid: string) => storeById(sid)?.name ?? sid;
  const best = compare[0];
  const split = b.strategy === "split" || used.length > 1;

  let why = "";
  if (compare.length > 1 && best) {
    const others = compare.slice(1);
    if (!split) {
      const diffs = others.map((o) =>
        o.missing > 0 ? `в ${name(o.storeId)} не хватает ${o.missing} товаров` : `в ${name(o.storeId)} вышло бы на ${tenge(o.total - best.total)} дороже`
      );
      why = `Всё выгоднее взять в ${name(best.storeId)}: ${diffs.join(", ")}. Поэтому не гоняю вас по нескольким магазинам.`;
    } else {
      const full = compare.find((c) => c.missing === 0);
      why = full
        ? `Разложил покупки по магазинам: так дешевле на ${tenge(Math.max(0, full.total - b.total))}, чем брать всё в ${name(full.storeId)}.`
        : "Разложил покупки по магазинам: ни в одном нет всего списка сразу.";
    }
  }

  return (
    <div className="section">
      <h3>🏪 Где покупать</h3>
      {used.map(([sid, total]) => (
        <div className="store-row" key={sid}>
          <span className="store-dot" style={{ background: storeById(sid)?.color ?? "var(--mint)" }} />
          <span style={{ flex: 1 }}>
            <b>{name(sid)}</b>
            <small>{count(sid)} товаров из списка</small>
            <small className="store-src">
              {realCount(sid) === count(sid)
                ? "все цены настоящие"
                : realCount(sid) > 0
                  ? `${realCount(sid)} по настоящим ценам, остальные примерно`
                  : "цены примерные"}
            </small>
          </span>
          <b>{tenge(total)}</b>
        </div>
      ))}
      {compare.length > 1 && (
        <div className="store-compare">
          <small>Если брать всю корзину в одном магазине:</small>
          {compare.map((c) => (
            <div key={c.storeId} className="store-compare-row">
              <span>
                {storeById(c.storeId)?.emoji} {name(c.storeId)}
              </span>
              <span>
                {tenge(c.total)}
                {c.missing > 0 ? ` · нет ${c.missing}` : ""}
              </span>
            </div>
          ))}
        </div>
      )}
      {why && <p className="store-why">{why}</p>}
      {allReal < b.lines.length && (
        <div className="receipt-cta">
          <span>
            {allReal > 0 ? `Настоящих цен ${allReal} из ${b.lines.length}.` : "Сейчас цены примерные."} Отсканируйте чек из магазина, и я пересчитаю по нему.
          </span>
          <button className="btn" onClick={onReceipt}>
            🧾 Чек
          </button>
        </div>
      )}
      {allReal === b.lines.length && (
        <button className="btn ghost small" style={{ marginBottom: 8 }} onClick={onReceipt}>
          🧾 Добавить чек
        </button>
      )}
      {recalc && <p className="store-why">{recalc}</p>}
      <button className="btn ghost small" onClick={onOpen}>
        Открыть список покупок
      </button>
    </div>
  );
}
