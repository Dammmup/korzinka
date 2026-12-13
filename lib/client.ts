"use client";
import type { Plan, Profile } from "./types";
import { defaultPortions } from "./rules";

export const PROFILE_KEY = "korzinka-profile-v1";
export const STEP_KEY = "korzinka-step-v1";
export const planKey = (id: string) => `korzinka-plan-${id}`;
export const LAST_PLAN_KEY = "korzinka-last-plan";

export const emptyProfile = (): Profile => ({
  stores: [],
  adults: 2,
  kids: 0,
  portions: defaultPortions(2, 0),
  meals: ["breakfast", "lunch", "dinner"],
  cookDays: [0, 2, 4],
  tools: ["stove", "pan", "pot"],
  diet: [],
  style: [],
  countCalories: false,
  kcalTarget: 2000,
  allergies: [],
  allergyOther: "",
  dislikes: [],
  dislikeOther: "",
  pantry: { fridge: [], table: ["salt", "oil"], cellar: [] },
  budget: 0,
  budgetPeriod: "days",
});

export function load<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
export function save(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* место закончилось или приватный режим */
  }
}

export async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || `Ошибка ${res.status}`);
  return data as T;
}

export const tenge = (n: number) => `${Math.round(n).toLocaleString("ru-RU")} ₸`;

export function savePlan(plan: Plan) {
  if (!plan.id) return;
  save(planKey(plan.id), plan);
  save(LAST_PLAN_KEY, plan.id);
}
