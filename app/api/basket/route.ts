import { RECIPE_MAP } from "@/lib/catalog";
import { buildBasket } from "@/lib/planner";
import { clientPrices, loadPriceBook } from "@/lib/prices";
import { normalizeProfile, normalizeRecipes, normalizeSlots } from "@/lib/validate";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const profile = normalizeProfile(body.profile);
  const slots = normalizeSlots(body.slots);
  const recipes = new Map(normalizeRecipes(body.recipes).map((r) => [r.id, r]));
  for (const s of slots) if (!recipes.has(s.recipeId) && RECIPE_MAP.has(s.recipeId)) recipes.set(s.recipeId, RECIPE_MAP.get(s.recipeId)!);
  const book = await loadPriceBook(profile.stores, clientPrices(body?.__prices));
  return Response.json({ basket: buildBasket(profile, slots, recipes, book), note: book.note });
}
