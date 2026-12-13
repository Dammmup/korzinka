import { PRODUCT_MAP } from "./catalog";
import { STORES } from "./stores";
import { defaultPortions } from "./rules";
import type { MealType, Profile, Recipe, Slot } from "./types";

const MEALS: MealType[] = ["breakfast", "lunch", "snack", "dinner"];
const arr = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 60) : []);
const int = (v: unknown, min: number, max: number, def: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};
const text = (v: unknown) => (typeof v === "string" ? v.slice(0, 200) : "");

export function normalizeProfile(raw: unknown): Profile {
  const o = (raw ?? {}) as Record<string, unknown>;
  const pantry = (o.pantry ?? {}) as Record<string, unknown>;
  const adults = int(o.adults, 0, 12, 2);
  const kids = int(o.kids, 0, 12, 0);
  const cookDays = [...new Set((Array.isArray(o.cookDays) ? o.cookDays : []).map((d) => int(d, 0, 6, 0)))];
  const meals = arr(o.meals).filter((m): m is MealType => MEALS.includes(m as MealType));
  return {
    stores: arr(o.stores).filter((s) => STORES.some((x) => x.id === s)),
    adults,
    kids,
    portions: int(o.portions, 1, 30, defaultPortions(adults, kids)),
    meals: meals.length ? MEALS.filter((m) => meals.includes(m)) : ["lunch", "dinner"],
    cookDays: cookDays.length ? cookDays : [0, 2, 4],
    tools: arr(o.tools),
    diet: arr(o.diet),
    style: arr(o.style),
    countCalories: Boolean(o.countCalories),
    kcalTarget: o.kcalTarget ? int(o.kcalTarget, 800, 5000, 2000) : undefined,
    allergies: arr(o.allergies),
    allergyOther: text(o.allergyOther),
    dislikes: arr(o.dislikes),
    dislikeOther: text(o.dislikeOther),
    pantry: {
      fridge: arr(pantry.fridge).filter((k) => PRODUCT_MAP.has(k)),
      table: arr(pantry.table).filter((k) => PRODUCT_MAP.has(k)),
      cellar: arr(pantry.cellar).filter((k) => PRODUCT_MAP.has(k)),
    },
    budget: int(o.budget, 0, 10_000_000, 30000),
    budgetPeriod: o.budgetPeriod === "week" ? "week" : "days",
  };
}

export function normalizeRecipes(raw: unknown): Recipe[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 80).flatMap((r) => {
    const o = r as Recipe;
    if (!o || typeof o.id !== "string" || !Array.isArray(o.ingredients)) return [];
    const ingredients = o.ingredients
      .filter((i) => i && PRODUCT_MAP.has(i.key) && Number(i.qty) > 0 && Number(i.qty) <= 800)
      .map((i) => ({ key: i.key, qty: Number(i.qty) }));
    return [{ ...o, ingredients }];
  });
}

export function normalizeSlots(raw: unknown): Slot[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 7 * 4).flatMap((s) => {
    const o = s as Slot;
    if (!o || typeof o.recipeId !== "string" || !MEALS.includes(o.meal)) return [];
    return [{ day: int(o.day, 0, 6, 0), meal: o.meal, recipeId: o.recipeId, cooked: Boolean(o.cooked), cookedOn: int(o.cookedOn, 0, 6, 0) }];
  });
}
