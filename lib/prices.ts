import { PRODUCTS, PRODUCT_MAP, CATALOG_META } from "./catalog";
import { STORES, storeById } from "./stores";
import { tryDb } from "./db";
import type { Deal, StorePrice } from "./types";
import { loadLive, type LiveStatus } from "./live";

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
  get(storeId: string, key: string): { price: number; oldPrice?: number; source: StorePrice["source"]; date?: string } | null;
  deals: Deal[];
  realPrices: boolean;
  realDeals: boolean;
  note: string;
  /** сколько товаров справочника имеют живую цену или цену из чека, по магазинам */
  coverage: Record<string, { live: number; receipt: number; db: number }>;
  live: LiveStatus[];
}

const RECEIPT_MAX_AGE_DAYS = 90;
const plural = (n: number, one: string, few: string, many: string) => {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
};
const rank = (s: StorePrice["source"]) => (s === "live" ? 3 : s === "receipt" ? 2 : s === "estimate" ? 0 : 1);

/** Цены из чеков, которые телефон присылает вместе с запросом (без базы они хранятся только на телефоне). */
export function clientPrices(raw: unknown): StorePrice[] {
  if (!Array.isArray(raw)) return [];
  const minDate = Date.now() - RECEIPT_MAX_AGE_DAYS * 86400000;
  const out: StorePrice[] = [];
  for (const x of raw.slice(0, 600)) {
    const o = x as Partial<StorePrice>;
    if (!o || typeof o.storeId !== "string" || !storeById(o.storeId)) continue;
    if (typeof o.productKey !== "string" || !PRODUCT_MAP.has(o.productKey)) continue;
    const price = Number(o.price);
    const est = estimatePrice(o.storeId, o.productKey) ?? 0;
    // защита от опечаток разбора: цена в 6 раз дальше справочной не принимается
    if (!(price > 0) || price > est * 6 || price < est / 6) continue;
    const at = typeof o.updatedAt === "string" ? Date.parse(o.updatedAt) : NaN;
    if (!Number.isFinite(at) || at < minDate) continue;
    out.push({ storeId: o.storeId, productKey: o.productKey, price: Math.round(price), source: "receipt", updatedAt: new Date(at).toISOString() });
  }
  return out;
}

export async function loadPriceBook(storeIds: string[], extra: StorePrice[] = []): Promise<PriceBook> {
  const stores = storeIds.filter((s) => storeById(s));
  const ids = stores.length ? stores : STORES.map((s) => s.id);
  const [db, live] = await Promise.all([tryDb(), loadLive(ids)]);
  const prices = new Map<string, StorePrice>();
  let deals: Deal[] = [];
  const put = (p: StorePrice) => {
    const id = `${p.storeId}:${p.productKey}`;
    const cur = prices.get(id);
    if (!cur || rank(p.source) > rank(cur.source) || (rank(p.source) === rank(cur.source) && p.updatedAt > cur.updatedAt)) prices.set(id, p);
  };
  if (db) {
    const now = new Date().toISOString();
    const [pr, dl] = await Promise.all([
      db.collection<StorePrice>("prices").find({ storeId: { $in: ids } }, { projection: { _id: 0 } }).toArray(),
      db
        .collection<Deal>("deals")
        .find({ storeId: { $in: ids }, $or: [{ validTo: { $exists: false } }, { validTo: { $gte: now } }] }, { projection: { _id: 0 } })
        .toArray(),
    ]);
    pr.forEach(put);
    deals = dl;
  }
  extra.filter((p) => ids.includes(p.storeId)).forEach(put);
  live.prices.forEach(put);
  // живые скидки заменяют скидки из базы для того же магазина
  const liveStores = new Set(live.deals.map((d) => d.storeId));
  deals = [...deals.filter((d) => !liveStores.has(d.storeId)), ...live.deals];
  const realDeals = deals.length > 0;
  // демо-скидки только для магазинов без настоящих данных
  const withReal = new Set([...deals.map((d) => d.storeId), ...live.status.filter((s) => s.ok).map((s) => s.storeId)]);
  deals = [...deals, ...demoDeals(ids.filter((s) => !withReal.has(s)))];
  const dealMap = new Map(deals.map((d) => [`${d.storeId}:${d.productKey}`, d]));

  const coverage: PriceBook["coverage"] = {};
  for (const sid of ids) coverage[sid] = { live: 0, receipt: 0, db: 0 };
  for (const p of prices.values()) {
    const c = coverage[p.storeId];
    if (!c) continue;
    if (p.source === "live") c.live++;
    else if (p.source === "receipt") c.receipt++;
    else if (p.source !== "estimate") c.db++;
  }
  const parts: string[] = [];
  for (const sid of ids) {
    const c = coverage[sid];
    const name = storeById(sid)!.name;
    if (c.live) parts.push(`${name}: ${c.live} ${plural(c.live, "цена", "цены", "цен")} с сайта`);
    if (c.receipt) parts.push(`${name}: ${c.receipt} ${plural(c.receipt, "цена", "цены", "цен")} из чеков`);
  }
  const failed = live.status
    .filter((st) => !st.ok && ids.includes(st.storeId))
    .map((st) => `${storeById(st.storeId)!.name}: ${/401|403|токен/i.test(st.error ?? "") ? "сайт пускает только после входа" : "сайт не ответил"}, цены примерные.`);
  const note0 = parts.length
    ? `Настоящие цены: ${parts.join("; ")}. Остальные примерные, по справочнику от ${CATALOG_META.updatedAt}.`
    : `Цены примерные: справочник по Алматы от ${CATALOG_META.updatedAt}. Добавьте чек из магазина, чтобы цены стали настоящими.`;
  const note = failed.length ? `${note0} ${failed.join(" ")}` : note0;

  return {
    deals,
    realPrices: prices.size > 0,
    realDeals,
    note,
    coverage,
    live: live.status,
    get(storeId, key) {
      const id = `${storeId}:${key}`;
      const deal = dealMap.get(id);
      const real = prices.get(id);
      const base = real?.price ?? estimatePrice(storeId, key);
      if (base == null) return null;
      const src = real?.source ?? "estimate";
      // демо-скидку не применяем поверх настоящей цены
      if (deal && deal.price < base && !(deal.demo && src !== "estimate"))
        return { price: deal.price, oldPrice: deal.oldPrice ?? base, source: deal.demo ? "estimate" : deal.source, date: real?.updatedAt };
      return { price: base, oldPrice: real?.oldPrice, source: src, date: src === "estimate" ? undefined : real?.updatedAt };
    },
  };
}
