import { clientPrices, loadPriceBook } from "@/lib/prices";
import { minBudget } from "@/lib/planner";
import { normalizeProfile } from "@/lib/validate";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const profile = normalizeProfile(body);
  const book = await loadPriceBook(profile.stores, clientPrices(body?.__prices));
  return Response.json({ min: minBudget(profile, book), note: book.note });
}
