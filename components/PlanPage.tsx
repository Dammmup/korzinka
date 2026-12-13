"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import PlanView from "./PlanView";
import { load, planKey, savePlan, STEP_KEY, save } from "@/lib/client";
import type { Plan } from "@/lib/types";

export default function PlanPage({ id }: { id: string }) {
  const router = useRouter();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    const local = load<Plan | null>(planKey(id), null);
    if (local) return setPlan(local);
    fetch(`/api/plan/${id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { plan: Plan }) => {
        const p = { ...d.plan, id };
        savePlan(p);
        setPlan(p);
      })
      .catch(() => setMissing(true));
  }, [id]);

  const onNew = () => {
    save(STEP_KEY, 0);
    router.push("/");
  };

  if (missing)
    return (
      <div className="shell">
        <div className="content intro">
          <div className="big">🤷</div>
          <h1>План не найден</h1>
          <p>Возможно, он сохранён только на другом телефоне.</p>
        </div>
        <div className="bottom">
          <div className="bottom-inner">
            <button className="btn" onClick={onNew}>
              Составить новый
            </button>
          </div>
        </div>
      </div>
    );
  if (!plan)
    return (
      <div className="shell">
        <div className="content intro">
          <div className="big bob">🧺</div>
        </div>
      </div>
    );
  return <PlanView plan={plan} onNew={onNew} />;
}
