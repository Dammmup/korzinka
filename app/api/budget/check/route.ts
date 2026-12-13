import { RECIPE_MAP } from "@/lib/catalog";
import { fitBudget } from "@/lib/planner";
import { clientPrices, loadPriceBook } from "@/lib/prices";
import { normalizeProfile, normalizeRecipes, normalizeSlots } from "@/lib/validate";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const profile = normalizeProfile(body.profile);
  const slots = normalizeSlots(body.slots);
  const recipes = new Map(normalizeRecipes(body.recipes).map((r) => [r.id, r]));
  for (const s of slots) if (!recipes.has(s.recipeId) && RECIPE_MAP.has(s.recipeId)) recipes.set(s.recipeId, RECIPE_MAP.get(s.recipeId)!);
  const book = await loadPriceBook(profile.stores, clientPrices(body?.__prices));
  const dealKeys = new Set(book.deals.map((d) => d.productKey));
  const { basket, changes } = fitBudget(profile, slots, recipes, book, dealKeys);
  const used = new Set(slots.map((s) => s.recipeId));
  return Response.json({
    basket,
    slots,
    recipes: [...recipes.values()].filter((r) => used.has(r.id)),
    changes,
    ok: basket.total <= profile.budget,
    note: book.note,
  });
}
