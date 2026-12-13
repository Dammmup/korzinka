import { RECIPES } from "@/lib/catalog";
import { generateRecipes } from "@/lib/groq";
import { buildSlots } from "@/lib/planner";
import { clientPrices, loadPriceBook } from "@/lib/prices";
import { normalizeProfile } from "@/lib/validate";
import { rateLimit } from "@/lib/ratelimit";

export const maxDuration = 60;

export async function POST(req: Request) {
  if (!rateLimit(req, 12)) return Response.json({ error: "Слишком много запросов, попробуйте через минуту" }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const profile = normalizeProfile(body);
  const book = await loadPriceBook(profile.stores, clientPrices(body?.__prices));
  const dealKeys = new Set(book.deals.map((d) => d.productKey));

  const countPerMeal: Record<string, number> = {};
  for (const m of profile.meals) countPerMeal[m] = Math.min(7, Math.max(2, profile.cookDays.length));
  const ai = await generateRecipes(profile, book.deals, countPerMeal);

  // AI-рецепты ставим первыми, библиотека остаётся запасом на случай нехватки
  const pool = ai.length ? [...ai, ...RECIPES] : RECIPES;
  const slots = buildSlots(profile, ai.length ? ai.concat(RECIPES.filter((r) => !ai.some((a) => a.meals.some((m) => r.meals.includes(m))))) : pool, dealKeys);
  const used = new Set(slots.map((s) => s.recipeId));
  const recipes = pool.filter((r) => used.has(r.id));
  return Response.json({ recipes, slots, aiUsed: recipes.some((r) => r.ai) });
}
