import { PRODUCTS, PRODUCT_MAP, CATALOG_META } from "./catalog";
import { STORES, storeById } from "./stores";
import { tryDb } from "./db";
import type { Deal, StorePrice } from "./types";

const round5 = (n: number) => Math.round(n / 5) * 5;

/** Справочная цена товара в магазине, если реальных данных нет. */
export function estimatePrice(storeId: string, productKey: string): number | null {
  const p = PRODUCT_MAP.get(productKey);
  const s = storeById(storeId);
  if (!p || !s) return null;
  return round5(p.price * s.estimateFactor);
}

function isoWeek(d = new Date()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return t.getUTCFullYear() * 100 + Math.ceil(((t.getTime() - y0.getTime()) / 86400000 + 1) / 7);
}

function seeded(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/**
 * Демо-скидки: меняются раз в неделю и всегда помечены demo=true.
 * Используются, только когда в базе нет настоящих скидок.
 */
export function demoDeals(storeIds: string[]): Deal[] {
  const week = isoWeek();
  const out: Deal[] = [];
  for (const sid of storeIds) {
    const rnd = seeded(week * 31 + sid.length * 977 + sid.charCodeAt(0) * 13);
    const pool = [...PRODUCTS].sort(() => rnd() - 0.5).slice(0, 10);
    for (const p of pool) {
      const percent = [10, 15, 20, 25, 30][Math.floor(rnd() * 5)];
      const oldPrice = estimatePrice(sid, p.key)!;
      out.push({ storeId: sid, productKey: p.key, oldPrice, price: round5(oldPrice * (1 - percent / 100)), percent, demo: true, source: "estimate" });
    }
  }
  return out;
}

export interface PriceBook {
  /** цена упаковки и скидка по магазину и товару */
  get(storeId: string, key: string): { price: number; oldPrice?: number; source: StorePrice["source"] } | null;
  deals: Deal[];
  realPrices: boolean;
  realDeals: boolean;
  note: string;
}

export async function loadPriceBook(storeIds: string[]): Promise<PriceBook> {
  const stores = storeIds.filter((s) => storeById(s));
  const ids = stores.length ? stores : STORES.map((s) => s.id);
  const db = await tryDb();
  const prices = new Map<string, StorePrice>();
  let deals: Deal[] = [];
  if (db) {
    const now = new Date().toISOString();
    const [pr, dl] = await Promise.all([
      db.collection<StorePrice>("prices").find({ storeId: { $in: ids } }, { projection: { _id: 0 } }).toArray(),
      db
        .collection<Deal>("deals")
        .find({ storeId: { $in: ids }, $or: [{ validTo: { $exists: false } }, { validTo: { $gte: now } }] }, { projection: { _id: 0 } })
        .toArray(),
    ]);
    pr.forEach((p) => prices.set(`${p.storeId}:${p.productKey}`, p));
    deals = dl;
  }
  const realDeals = deals.length > 0;
  if (!realDeals) deals = demoDeals(ids);
  const dealMap = new Map(deals.map((d) => [`${d.storeId}:${d.productKey}`, d]));

  return {
    deals,
    realPrices: prices.size > 0,
    realDeals,
    note:
      prices.size > 0
        ? "Часть цен загружена в базу, остальные примерные."
        : `Цены примерные: справочник по Алматы от ${CATALOG_META.updatedAt}. Скидки ${realDeals ? "из базы" : "демонстрационные"}.`,
    get(storeId, key) {
      const id = `${storeId}:${key}`;
      const deal = dealMap.get(id);
      const real = prices.get(id);
      const base = real?.price ?? estimatePrice(storeId, key);
      if (base == null) return null;
      if (deal && deal.price < base) return { price: deal.price, oldPrice: deal.oldPrice ?? base, source: deal.source };
      return { price: base, oldPrice: real?.oldPrice, source: real?.source ?? "estimate" };
    },
  };
}
