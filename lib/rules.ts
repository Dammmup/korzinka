import { PRODUCT_MAP } from "./catalog";
import type { MealType, Profile, Recipe } from "./types";

export const MEAL_LABEL: Record<MealType, string> = {
  breakfast: "Завтрак",
  lunch: "Обед",
  snack: "Полдник",
  dinner: "Ужин",
};
export const MEAL_ORDER: MealType[] = ["breakfast", "lunch", "snack", "dinner"];
export const DAY_SHORT = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
export const DAY_FULL = ["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"];

const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[,;\n]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3);

/** Можно ли этот товар человеку с таким профилем */
export function productOk(key: string, p: Profile): boolean {
  const prod = PRODUCT_MAP.get(key);
  if (!prod) return false;
  if (prod.allergens.some((a) => p.allergies.includes(a))) return false;
  if (prod.dislikes.some((d) => p.dislikes.includes(d))) return false;
  if (p.diet.includes("vegan") && !prod.vegan) return false;
  const name = prod.name.toLowerCase();
  // свободный текст: «киви, клубника» — отсекаем товары, в названии которых есть эти слова (по первым 4 буквам)
  for (const w of [...words(p.allergyOther), ...words(p.dislikeOther)]) {
    if (name.includes(w.slice(0, Math.min(w.length, 5)))) return false;
  }
  return true;
}

export function recipeAllowed(r: Recipe, p: Profile, opts: { strictTools: boolean }): boolean {
  if (!r.ingredients.every((i) => productOk(i.key, p))) return false;
  if (opts.strictTools && !r.tools.every((t) => p.tools.includes(t))) return false;
  return true;
}

/** Чем выше, тем лучше рецепт подходит под ответы */
export function recipeScore(r: Recipe, p: Profile, dealKeys: Set<string>): number {
  let s = 0;
  for (const d of p.diet) if (r.diets.includes(d)) s += 3;
  if (p.diet.includes("protein")) s += r.protein / 10;
  if (p.diet.includes("pp") && r.kcal < 500) s += 1;
  for (const st of p.style) if (r.styles.includes(st)) s += 2.5;
  if (p.style.includes("quick20")) s += r.minutes <= 20 ? 2 : r.minutes > 45 ? -3 : 0;
  s += r.ingredients.filter((i) => dealKeys.has(i.key)).length * 0.8;
  if (p.kids > 0 && r.ingredients.some((i) => i.key === "chili")) s -= 3;
  return s;
}

export function planDays(p: Profile): number[] {
  const cook = [...p.cookDays].sort((a, b) => a - b);
  return p.budgetPeriod === "week" ? [0, 1, 2, 3, 4, 5, 6] : cook;
}

export function defaultPortions(adults: number, kids: number) {
  return Math.max(1, Math.ceil(adults + kids * 0.6));
}
