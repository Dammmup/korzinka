import { tryDb } from "@/lib/db";
import { isAdmin } from "@/lib/auth";
import { saveResult } from "@/lib/adapters";
import { parseArbuzProducts, arbuzToResult } from "@/lib/adapters/arbuz";
import { PRODUCT_MAP } from "@/lib/catalog";
import { storeById } from "@/lib/stores";
import type { Deal, StorePrice } from "@/lib/types";

/**
 * Загрузка цен и скидок.
 * JSON: {"prices":[{"storeId":"magnum","productKey":"milk","price":610}],
 *        "deals":[{"storeId":"small","productKey":"eggs","price":790,"oldPrice":900,"validTo":"2026-12-20"}]}
 * CSV (Content-Type: text/csv): type,storeId,productKey,price,oldPrice,validTo
 * Сохранённый ответ Arbuz.kz: {"arbuz": {"data":[...]}} — товары сами сопоставятся со справочником.
 */
export async function POST(req: Request) {
  if (!isAdmin(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const db = await tryDb();
  if (!db) return Response.json({ error: "MONGODB_URI не задан" }, { status: 500 });

  let rows: { type: string; storeId: string; productKey: string; price: number; oldPrice?: number; validTo?: string }[] = [];
  if ((req.headers.get("content-type") ?? "").includes("text/csv")) {
    const lines = (await req.text()).split(/\r?\n/).filter(Boolean);
    rows = lines.slice(1).map((l) => {
      const [type, storeId, productKey, price, oldPrice, validTo] = l.split(",").map((x) => x.trim());
      return { type, storeId, productKey, price: Number(price), oldPrice: oldPrice ? Number(oldPrice) : undefined, validTo: validTo || undefined };
    });
  } else {
    const body = await req.json().catch(() => ({}));
    if (body.arbuz) {
      const items = parseArbuzProducts(body.arbuz);
      const r = arbuzToResult(items);
      await saveResult(db, r);
      return Response.json({ items: items.length, prices: r.prices.length, deals: r.deals.length, skipped: r.skipped });
    }
    rows = [
      ...((body.prices ?? []) as typeof rows).map((r) => ({ ...r, type: "price" })),
      ...((body.deals ?? []) as typeof rows).map((r) => ({ ...r, type: "deal" })),
    ];
  }

  const now = new Date().toISOString();
  const errors: string[] = [];
  const prices: StorePrice[] = [];
  const deals: Deal[] = [];
  rows.forEach((r, i) => {
    if (!storeById(r.storeId) || !PRODUCT_MAP.has(r.productKey) || !(r.price > 0)) {
      errors.push(`строка ${i + 1}: неизвестный магазин, товар или цена`);
      return;
    }
    if (r.type === "deal" && r.oldPrice && r.oldPrice > r.price) {
      deals.push({
        storeId: r.storeId,
        productKey: r.productKey,
        price: r.price,
        oldPrice: r.oldPrice,
        percent: Math.round((1 - r.price / r.oldPrice) * 100),
        validTo: r.validTo ? new Date(r.validTo).toISOString() : undefined,
        source: "import",
      });
    } else {
      prices.push({ storeId: r.storeId, productKey: r.productKey, price: r.price, oldPrice: r.oldPrice, source: "import", updatedAt: now });
    }
  });
  await saveResult(db, { prices, deals });
  return Response.json({ prices: prices.length, deals: deals.length, errors });
}
