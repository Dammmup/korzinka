import { clientPrices, loadPriceBook } from "@/lib/prices";
import { PRODUCT_MAP } from "@/lib/catalog";
import { productOk } from "@/lib/rules";
import { normalizeProfile } from "@/lib/validate";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const profile = normalizeProfile(body);
  const book = await loadPriceBook(profile.stores, clientPrices(body?.__prices));
  const deals = book.deals
    .filter((d) => productOk(d.productKey, profile))
    .map((d) => ({ ...d, name: PRODUCT_MAP.get(d.productKey)?.name ?? d.productKey }))
    .sort((a, b) => b.percent - a.percent);
  return Response.json({ deals, realDeals: book.realDeals, note: book.note, coverage: book.coverage, live: book.live });
}
