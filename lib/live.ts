import { parseArbuzProducts, arbuzToResult, matchProductKey, parseQty } from "./adapters/arbuz";
import { PRODUCT_MAP } from "./catalog";
import type { Deal, StorePrice } from "./types";

/**
 * Живые цены с сайтов магазинов. Владелец приложения сам выбрал этот вариант для личного пользования
 * (Arbuz и Galmart просят программы не опрашивать /api/). Ответ кэшируется на сервере на 6 часов,
 * так что магазин получает несколько запросов в день, а не по запросу на каждый план.
 * Отключить: LIVE_PRICES=off. Свои адреса: ARBUZ_SOURCE_URLS, GALMART_SOURCE_URLS (через запятую).
 */

const REVALIDATE = 6 * 3600;
const DEFAULT_ARBUZ = ["https://arbuz.kz/api/v1/shop/publications-products/252416"];
const DEFAULT_GALMART = ["https://galmart.kz/api/v2/catalog/homepage/"];

export interface LiveStatus {
  storeId: string;
  ok: boolean;
  /** сколько товаров пришло и сколько из них совпало с нашим справочником */
  items: number;
  matched: number;
  deals: number;
  error?: string;
  checkedAt: string;
}

export interface LiveResult {
  prices: StorePrice[];
  deals: Deal[];
  status: LiveStatus[];
}

const urls = (env: string | undefined, def: string[], host: RegExp) =>
  (env ? env.split(",") : def).map((u) => u.trim()).filter((u) => host.test(u));

async function getJson(url: string, auth?: string): Promise<unknown> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(url, {
      headers: { accept: "application/json", "accept-language": "ru", ...(auth ? { authorization: `Bearer ${auth}` } : {}) },
      signal: ctrl.signal,
      next: { revalidate: REVALIDATE, tags: ["live-prices"] },
    });
    if (!res.ok) throw new Error(`магазин ответил ${res.status}`);
    return await res.json();
  } catch (e) {
    const err = e as Error & { cause?: { code?: string; message?: string } };
    if (err.message === "fetch failed" && err.cause) err.message = `не удалось связаться с сайтом (${err.cause.code ?? err.cause.message ?? "сеть"})`;
    throw new Error(err.name === "AbortError" ? "магазин не ответил за 8 секунд" : err.message);
  } finally {
    clearTimeout(t);
  }
}

type Raw = Record<string, unknown>;
const num = (v: unknown) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(",", ".").replace(/[^\d.]/g, "")) : NaN;
  return Number.isFinite(n) ? n : undefined;
};

/** Ищет в любом JSON массивы товаров: объекты с названием и ценой. Для сайтов, чей формат мы не видели. */
export function findProductLike(json: unknown, depth = 0, out: { name: string; price: number; oldPrice?: number; weight: string }[] = []) {
  if (depth > 7 || !json || typeof json !== "object") return out;
  if (Array.isArray(json)) {
    for (const x of json) findProductLike(x, depth + 1, out);
    return out;
  }
  const o = json as Raw;
  const name = typeof o.name === "string" ? o.name : typeof o.title === "string" ? o.title : "";
  const priceRaw = o.priceActual ?? o.price_actual ?? o.price ?? o.salePrice ?? o.sale_price ?? o.currentPrice ?? o.current_price;
  const price = typeof priceRaw === "object" && priceRaw ? num((priceRaw as Raw).value ?? (priceRaw as Raw).amount ?? (priceRaw as Raw).current) : num(priceRaw);
  if (name && price && price > 0 && price < 1_000_000) {
    const old = num(o.pricePrevious ?? o.oldPrice ?? o.old_price ?? o.priceOld ?? o.regularPrice ?? o.regular_price);
    const weight = [o.weight, o.measure, o.unit, o.volume, o.size].filter((x) => typeof x === "string").join(" ");
    out.push({ name, price, oldPrice: old && old > price ? old : undefined, weight });
  }
  for (const v of Object.values(o)) if (v && typeof v === "object") findProductLike(v, depth + 1, out);
  return out;
}

function genericToResult(list: ReturnType<typeof findProductLike>, storeId: string) {
  const now = new Date().toISOString();
  const best = new Map<string, StorePrice>();
  for (const it of list) {
    const key = matchProductKey(it.name);
    const prod = key ? PRODUCT_MAP.get(key) : undefined;
    const qty = parseQty(`${it.name} ${it.weight}`, "");
    if (!key || !prod || !qty || qty.unit !== prod.unit) continue;
    const k = prod.packSize / qty.value;
    const price = Math.round(it.price * k);
    const cur = best.get(key);
    if (!cur || price < cur.price)
      best.set(key, { storeId, productKey: key, price, oldPrice: it.oldPrice ? Math.round(it.oldPrice * k) : undefined, source: "live", updatedAt: now, sourceName: it.name });
  }
  const prices = [...best.values()];
  const deals: Deal[] = prices
    .filter((p) => p.oldPrice && p.oldPrice > p.price)
    .map((p) => ({ storeId, productKey: p.productKey, price: p.price, oldPrice: p.oldPrice!, percent: Math.round((1 - p.price / p.oldPrice!) * 100), source: "live" }));
  return { prices, deals };
}

async function loadArbuz(): Promise<LiveResult> {
  const checkedAt = new Date().toISOString();
  const list = urls(process.env.ARBUZ_SOURCE_URLS, DEFAULT_ARBUZ, /^https:\/\/arbuz\.kz\//);
  try {
    // Arbuz отвечает 401 без токена. Токен владелец задаёт сам в Vercel: ARBUZ_TOKEN
    const token = process.env.ARBUZ_TOKEN?.replace(/^Bearer\s+/i, "").trim();
    const items = (await Promise.all(list.map((u) => getJson(u, token)))).flatMap((j) => parseArbuzProducts(j));
    const r = arbuzToResult(items, "arbuz");
    const prices = r.prices.map((p) => ({ ...p, source: "live" as const }));
    const deals = r.deals.map((d) => ({ ...d, source: "live" as const }));
    return { prices, deals, status: [{ storeId: "arbuz", ok: items.length > 0, items: items.length, matched: prices.length, deals: deals.length, checkedAt, error: items.length ? undefined : "в ответе нет товаров" }] };
  } catch (e) {
    const msg = (e as Error).message;
    const error = /401|403/.test(msg) ? `${msg}: Arbuz пускает только с токеном (ARBUZ_TOKEN в Vercel)` : msg;
    return { prices: [], deals: [], status: [{ storeId: "arbuz", ok: false, items: 0, matched: 0, deals: 0, error, checkedAt }] };
  }
}

async function loadGalmart(): Promise<LiveResult> {
  const checkedAt = new Date().toISOString();
  const list = urls(process.env.GALMART_SOURCE_URLS, DEFAULT_GALMART, /^https:\/\/galmart\.kz\//);
  try {
    const found = (await Promise.all(list.map((u) => getJson(u)))).flatMap((j) => findProductLike(j));
    const r = genericToResult(found, "galmart");
    return { ...r, status: [{ storeId: "galmart", ok: found.length > 0, items: found.length, matched: r.prices.length, deals: r.deals.length, checkedAt, error: found.length ? undefined : "в ответе нет товаров с ценой" }] };
  } catch (e) {
    return { prices: [], deals: [], status: [{ storeId: "galmart", ok: false, items: 0, matched: 0, deals: 0, error: (e as Error).message, checkedAt }] };
  }
}

const LOADERS: Record<string, () => Promise<LiveResult>> = { arbuz: loadArbuz, galmart: loadGalmart };
export const LIVE_STORES = Object.keys(LOADERS);
export const liveEnabled = () => process.env.LIVE_PRICES !== "off";

export async function loadLive(storeIds: string[]): Promise<LiveResult> {
  if (!liveEnabled()) return { prices: [], deals: [], status: [] };
  const parts = await Promise.all(storeIds.filter((s) => LOADERS[s]).map((s) => LOADERS[s]()));
  return { prices: parts.flatMap((p) => p.prices), deals: parts.flatMap((p) => p.deals), status: parts.flatMap((p) => p.status) };
}
