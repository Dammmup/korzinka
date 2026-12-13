"use client";
import type { Plan, Profile, StorePrice } from "./types";
import { defaultPortions } from "./rules";

export const PROFILE_KEY = "korzinka-profile-v1";
export const STEP_KEY = "korzinka-step-v1";
export const planKey = (id: string) => `korzinka-plan-${id}`;
export const LAST_PLAN_KEY = "korzinka-last-plan";

export const emptyProfile = (): Profile => ({
  stores: ["arbuz"],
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

/** Arbuz включён по умолчанию; в старые профили добавляется один раз (потом можно снять) */
export const ARBUZ_DEFAULT_KEY = "korzinka-arbuz-default-v1";
export function withArbuzDefault(p: Profile): Profile {
  if (load<boolean>(ARBUZ_DEFAULT_KEY, false)) return p;
  save(ARBUZ_DEFAULT_KEY, true);
  return p.stores.includes("arbuz") ? p : { ...p, stores: [...p.stores, "arbuz"] };
}

/** Почему сайт магазина не дал цены, простыми словами */
export function liveProblem(error?: string) {
  if (!error) return "сайт не ответил";
  return /401|403|токен/i.test(error) ? "сайт пускает только после входа" : "сайт не ответил";
}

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

/** Чек, сохранённый на телефоне */
export interface SavedReceipt {
  id: string;
  storeId: string;
  date: string;
  seller?: string;
  total?: number;
  ofd: string;
  itemCount: number;
  prices: StorePrice[];
}
export const RECEIPTS_KEY = "korzinka-receipts-v1";
export const loadReceipts = () => load<SavedReceipt[]>(RECEIPTS_KEY, []);
export const saveReceipts = (r: SavedReceipt[]) => save(RECEIPTS_KEY, r.slice(0, 60));
/** Цены из чеков для сервера: по каждому товару в магазине самая свежая */
export function receiptPrices(): StorePrice[] {
  const best = new Map<string, StorePrice>();
  for (const r of loadReceipts())
    for (const p of r.prices) {
      const id = `${p.storeId}:${p.productKey}`;
      const cur = best.get(id);
      if (!cur || p.updatedAt > cur.updatedAt) best.set(id, p);
    }
  return [...best.values()];
}

export async function post<T>(url: string, body: unknown): Promise<T> {
  const withPrices = body && typeof body === "object" && !Array.isArray(body) ? { ...(body as object), __prices: receiptPrices() } : body;
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(withPrices) });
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
