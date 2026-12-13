"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import Wizard from "./Wizard";
import Analysis from "./Analysis";
import { emptyProfile, LAST_PLAN_KEY, load, PROFILE_KEY, save, STEP_KEY, withArbuzDefault } from "@/lib/client";
import type { Plan, Profile } from "@/lib/types";

type Phase = "intro" | "wizard" | "analysis";

export default function App() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [phase, setPhase] = useState<Phase>("intro");
  const [profile, setProfileState] = useState<Profile>(emptyProfile());
  const [step, setStepState] = useState(0);
  const [lastPlan, setLastPlan] = useState<string | null>(null);

  useEffect(() => {
    const stored = load<Partial<Profile> | null>(PROFILE_KEY, null);
    const p = withArbuzDefault({ ...emptyProfile(), ...(stored ?? {}) });
    setProfileState(p);
    if (stored) save(PROFILE_KEY, p);
    setStepState(load<number>(STEP_KEY, 0));
    setLastPlan(load<string | null>(LAST_PLAN_KEY, null));
    setReady(true);
  }, []);

  const setProfile = (p: Profile) => {
    setProfileState(p);
    save(PROFILE_KEY, p);
  };
  const setStep = (n: number) => {
    setStepState(n);
    save(STEP_KEY, n);
  };
  const onPlan = useCallback((plan: Plan) => router.push(`/plan/${plan.id}`), [router]);

  if (!ready) return null;

  if (phase === "wizard")
    return <Wizard profile={profile} setProfile={setProfile} step={step} setStep={setStep} onDone={() => setPhase("analysis")} onExit={() => setPhase("intro")} />;
  if (phase === "analysis") return <Analysis profile={profile} onDone={onPlan} onBack={() => setPhase("wizard")} />;

  return (
    <div className="shell">
      <div className="content intro">
        <div className="floaters" aria-hidden>
          {["🥕", "🍅", "🥚", "🧀", "🥦", "🍋"].map((e, i) => (
            <span key={e} style={{ left: `${8 + i * 15}%`, top: `${(i % 2) * 40 + 10}px`, animationDelay: `${i * 0.5}s` }}>
              {e}
            </span>
          ))}
        </div>
        <motion.div className="big" initial={{ scale: 0.5, rotate: -10 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 220, damping: 12 }}>
          🧺
        </motion.div>
        <motion.h1 initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
          Корзинка
        </motion.h1>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }}>
          Отвечу на 12 вопросов, подберу меню на неделю, соберу корзину по скидкам и уложусь в ваш бюджет.
        </motion.p>
      </div>
      <div className="bottom">
        <div className="bottom-inner" style={{ display: "grid", gap: 8 }}>
          <motion.button className="btn" whileTap={{ scale: 0.97 }} onClick={() => setPhase("wizard")}>
            {step > 0 ? "Продолжить опрос" : "Начать"}
          </motion.button>
          {lastPlan && (
            <button className="btn ghost" onClick={() => router.push(`/plan/${lastPlan}`)}>
              Открыть последний план
            </button>
          )}
          {step > 0 && (
            <button
              className="btn ghost"
              onClick={() => {
                setStep(0);
                setPhase("wizard");
              }}
            >
              Пройти заново
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
