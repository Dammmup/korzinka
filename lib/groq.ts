import Groq from "groq-sdk";
import { PRODUCTS, PRODUCT_MAP } from "./catalog";
import { MEAL_LABEL, productOk } from "./rules";
import type { Deal, MealType, Profile, Recipe } from "./types";

export const hasGroq = () => Boolean(process.env.GROQ_API_KEY);

const TOOLS = ["stove", "oven", "microwave", "blender", "grinder", "grater", "airfryer", "multicooker", "pan", "pot", "mixer", "toaster", "steamer"];
const MEALS: MealType[] = ["breakfast", "lunch", "dinner", "snack"];
const STYLES = ["quick20", "pan", "delivery", "light"];
const DIETS = ["vegan", "protein", "pp", "soupy", "fish", "home"];

/** Просит Groq придумать рецепты только из товаров справочника. Возвращает [] при любой ошибке. */
export async function generateRecipes(p: Profile, deals: Deal[], countPerMeal: Record<string, number>): Promise<Recipe[]> {
  if (!hasGroq()) return [];
  const client = new Groq({ apiKey: process.env.GROQ_API_KEY, maxRetries: 1, timeout: 45_000 });
  const allowed = PRODUCTS.filter((x) => productOk(x.key, p));
  const dealKeys = [...new Set(deals.map((d) => d.productKey))].filter((k) => allowed.some((a) => a.key === k));

  const want = Object.entries(countPerMeal)
    .map(([m, n]) => `${MEAL_LABEL[m as MealType]} (${m}): ${n}`)
    .join(", ");

  const system = `Ты домашний повар и диетолог в Алматы. Придумываешь простые рецепты на русском языке из продуктов, которые можно купить в обычном супермаркете.
Отвечай только JSON без пояснений.`;

  const user = `Нужны разные рецепты по приёмам пищи: ${want}.
Едоков: взрослых ${p.adults}, детей ${p.kids}.
Стиль питания: ${p.diet.join(", ") || "без ограничений"} (vegan = веганское, protein = больше белка, pp = правильное питание, soupy = супы и жидкие блюда, fish = рыбное, home = домашняя еда).
Как готовим: ${p.style.join(", ") || "любой"} (quick20 = до 20 минут, pan = только сковорода, delivery = как из доставки, light = лёгкое и свежее).
Инструменты на кухне (используй только их): ${p.tools.join(", ") || "нет"}.
${p.countCalories ? `Считаем калории, цель около ${p.kcalTarget ?? 2000} ккал в день на взрослого.` : ""}
Аллергия и нелюбимое уже убраны из списка продуктов. Дополнительно не использовать: ${[p.allergyOther, p.dislikeOther].filter(Boolean).join("; ") || "-"}.
По возможности используй товары со скидкой: ${dealKeys.join(", ") || "-"}.

Разрешённые продукты (key | название | единица). Используй ТОЛЬКО эти key:
${allowed.map((x) => `${x.key} | ${x.name} | ${x.unit}`).join("\n")}

Формат ответа:
{"recipes":[{"id":"латиница_без_пробелов","title":"Название","emoji":"один эмодзи","meals":["lunch"],"minutes":25,
"tools":["stove","pan"],"styles":["quick20"],"diets":["home"],"kcal":450,"protein":30,"fat":15,"carbs":40,
"ingredients":[{"key":"chicken_fillet","qty":150}],"steps":["шаг 1","шаг 2"]}]}
qty указывай на ОДНУ взрослую порцию в единицах товара (g, ml или pcs). kcal, protein, fat, carbs тоже на порцию.
tools из списка: ${TOOLS.join(", ")}.`;

  try {
    const res = await client.chat.completions.create({
      model: process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
      temperature: 0.7,
      max_completion_tokens: 6000,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    });
    const text = res.choices[0]?.message?.content ?? "{}";
    const raw = JSON.parse(text) as { recipes?: unknown[] };
    return (raw.recipes ?? []).map((r, i) => sanitize(r, i, p)).filter((r): r is Recipe => r !== null);
  } catch (e) {
    console.error("Groq не ответил, беру встроенную библиотеку:", (e as Error).message);
    return [];
  }
}

const num = (v: unknown, min: number, max: number, def: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};
const strs = (v: unknown, allowed: string[]) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && allowed.includes(x)) : []);

/** Проверяем ответ модели: только известные товары, разумные количества, без запрещённого. */
function sanitize(r: unknown, i: number, p: Profile): Recipe | null {
  if (!r || typeof r !== "object") return null;
  const o = r as Record<string, unknown>;
  const ingredients = Array.isArray(o.ingredients)
    ? (o.ingredients as Record<string, unknown>[])
        .filter((x) => typeof x?.key === "string" && PRODUCT_MAP.has(x.key as string))
        .map((x) => ({ key: x.key as string, qty: num(x.qty, 0.1, 800, 0) }))
        .filter((x) => x.qty > 0)
    : [];
  if (ingredients.length < 2) return null;
  if (!ingredients.every((x) => productOk(x.key, p))) return null;
  const meals = strs(o.meals, MEALS) as MealType[];
  if (!meals.length) return null;
  const title = typeof o.title === "string" ? o.title.slice(0, 80) : "";
  if (!title) return null;
  return {
    id: `ai_${i}_${String(o.id ?? "r").replace(/[^a-z0-9_]/gi, "").slice(0, 30)}`,
    title,
    emoji: typeof o.emoji === "string" ? [...o.emoji][0] ?? "🍽️" : "🍽️",
    meals,
    minutes: num(o.minutes, 3, 240, 30),
    tools: strs(o.tools, TOOLS),
    styles: strs(o.styles, STYLES),
    diets: strs(o.diets, DIETS),
    kcal: num(o.kcal, 50, 1500, 450),
    protein: num(o.protein, 0, 150, 20),
    fat: num(o.fat, 0, 150, 15),
    carbs: num(o.carbs, 0, 250, 40),
    ingredients,
    steps: Array.isArray(o.steps) ? (o.steps as unknown[]).filter((s): s is string => typeof s === "string").slice(0, 8).map((s) => s.slice(0, 300)) : [],
    ai: true,
  };
}
