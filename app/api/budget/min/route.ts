import { loadPriceBook } from "@/lib/prices";
import { minBudget } from "@/lib/planner";
import { normalizeProfile } from "@/lib/validate";

export async function POST(req: Request) {
  const profile = normalizeProfile(await req.json().catch(() => ({})));
  const book = await loadPriceBook(profile.stores);
  return Response.json({ min: minBudget(profile, book), note: book.note });
}
