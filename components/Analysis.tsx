"use client";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { post, savePlan, tenge } from "@/lib/client";
import type { Basket, Deal, Plan, Profile, Recipe, Slot } from "@/lib/types";
import { StageArt } from "./Loaders";
import { shortLabel } from "@/lib/catalog";

const STAGES = [
  { title: "Смотрю скидки недели", sub: "в выбранных магазинах" },
  { title: "Подбираю рецепты", sub: "под ваши вкусы и технику" },
  { title: "Считаю корзину", sub: "по упаковкам и ценам" },
  { title: "Сверяюсь с бюджетом", sub: "и заменяю дорогое, если нужно" },
  { title: "Составляю план", sub: "по дням и приёмам пищи" },
];

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** каждый этап показывается хотя бы немного, чтобы анимация успела сыграть */
async function atLeast<T>(ms: number, p: Promise<T>) {
  const [v] = await Promise.all([p, wait(ms)]);
  return v;
}

export default function Analysis({ profile, onDone, onBack }: { profile: Profile; onDone: (plan: Plan) => void; onBack: () => void }) {
  const [stage, setStage] = useState(0);
  const [detail, setDetail] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const started = useRef(-1);

  useEffect(() => {
    if (started.current === attempt) return;
    started.current = attempt;
    (async () => {
      try {
        setError("");
        setStage(0);
        setDetail("");
        const d = await atLeast(1600, post<{ deals: (Deal & { name: string })[]; realDeals: boolean; note: string }>("/api/deals", profile));
        const real = d.deals.filter((x) => !x.demo);
        const shown = real.length ? real : d.deals;
        setDetail(
          shown.length
            ? `${real.length ? `Нашёл ${real.length} настоящих скидок` : `Настоящих скидок нет, примерные: ${shown.length}`}: ${shown
                .slice(0, 2)
                .map((x) => `${shortLabel(x.name)} −${x.percent}%`)
                .join(", ")}`
            : "Скидок не нашёл"
        );

        setStage(1);
        const r = await atLeast(1800, post<{ recipes: Recipe[]; slots: Slot[]; aiUsed: boolean }>("/api/recipes", profile));
        setDetail(`${r.recipes.length} блюд${r.aiUsed ? ", придумано с помощью ИИ" : " из библиотеки"}`);

        setStage(2);
        const b = await atLeast(1400, post<{ basket: Basket; note: string }>("/api/basket", { profile, slots: r.slots, recipes: r.recipes }));
        setDetail(`${b.basket.lines.length} позиций на ${tenge(b.basket.total)}`);

        setStage(3);
        const c = await atLeast(
          1600,
          post<{ basket: Basket; slots: Slot[]; recipes: Recipe[]; changes: string[]; ok: boolean; note: string }>("/api/budget/check", {
            profile,
            slots: r.slots,
            recipes: r.recipes,
          })
        );
        setDetail(c.ok ? `Укладываемся: ${tenge(c.basket.total)} из ${tenge(profile.budget)}` : `Выходит ${tenge(c.basket.total)}, это больше бюджета`);

        setStage(4);
        const draft: Plan = {
          createdAt: new Date().toISOString(),
          profile,
          recipes: c.recipes,
          slots: c.slots,
          basket: c.basket,
          budget: { limit: profile.budget, total: c.basket.total, ok: c.ok, changes: c.changes },
          aiUsed: c.recipes.some((x) => x.ai),
          pricesNote: c.note,
        };
        const saved = await atLeast(1300, post<{ id: string; plan: Plan }>("/api/plan", draft));
        const plan = { ...draft, id: saved.id, createdAt: saved.plan.createdAt };
        savePlan(plan);
        setStage(5);
        await wait(500);
        onDone(plan);
      } catch (e) {
        setError((e as Error).message || "Что-то пошло не так");
      }
    })();
  }, [attempt, profile, onDone]);

  const shown = Math.min(stage, STAGES.length - 1);
  return (
    <div className="shell">
      <div className="stage-wrap">
        <div className="stage-art" aria-hidden>
          <AnimatePresence initial={false}>
            <motion.div
              key={shown}
              style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 1.15, opacity: 0, transition: { duration: 0.18 } }}
              transition={{ scale: { type: "spring", stiffness: 320, damping: 20 }, opacity: { duration: 0.2 } }}
            >
              <StageArt stage={shown} />
            </motion.div>
          </AnimatePresence>
        </div>
        <div className="stage-title" aria-live="polite">
          {error ? "Не получилось 😕" : STAGES[shown].title}
        </div>
        <div className="stage-sub">{error || detail || STAGES[shown].sub}</div>

        <div className="stage-list">
          {STAGES.map((s, i) => (
            <motion.div
              key={s.title}
              className={`stage-item ${i < stage ? "done" : i === stage ? "active" : ""}`}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.08 }}
            >
              <span className="stage-dot">{i < stage ? "✓" : i + 1}</span>
              {s.title}
            </motion.div>
          ))}
        </div>
      </div>
      {error && (
        <div className="bottom">
          <div className="bottom-inner" style={{ display: "grid", gap: 8 }}>
            <button className="btn" onClick={() => setAttempt((a) => a + 1)}>
              Попробовать ещё раз
            </button>
            <button className="btn ghost" onClick={onBack}>
              Вернуться к ответам
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
