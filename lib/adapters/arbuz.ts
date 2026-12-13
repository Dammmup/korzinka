import type { StoreAdapter, AdapterResult } from "./types";
import type { Deal, StorePrice, Unit } from "../types";
import { PRODUCT_MAP } from "../catalog";

/**
 * Разбор ответа Arbuz.kz (форма взята из примера, который прислал владелец приложения).
 * Ожидается объект с массивом `data` товаров, у каждого товара есть:
 * name, priceActual, pricePrevious, priceSpecial, discount, badges, measure, weight,
 * nutrition, isAvailable, catalogId, catalogName, additionalInformation.categoryLevel1, image, uri.
 */

export interface ArbuzItem {
  arbuzId: string;
  name: string;
  price: number;
  oldPrice?: number;
  discountPercent?: number;
  measure: string;
  weight: string;
  qty?: { value: number; unit: Unit };
  nutrition?: { kcal?: number; protein?: number; fat?: number; carbs?: number };
  available: boolean;
  catalogId?: string;
  catalogName?: string;
  category?: string;
  image?: string;
  url?: string;
}

type Raw = Record<string, unknown>;
const num = (v: unknown) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(",", ".").replace(/[^\d.]/g, "")) : NaN;
  return Number.isFinite(n) ? n : undefined;
};
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

/** "1 шт", "900 г", "1 кг", "0,5 л", "450 мл" → количество в г, мл или шт */
export function parseQty(weight: string, measure: string): ArbuzItem["qty"] {
  const m = (weight || "").toLowerCase().replace(",", ".").match(/([\d.]+)\s*(кг|г|гр|л|мл|шт)/);
  const value = m ? Number(m[1]) : 1;
  const u = m ? m[2] : (measure || "").toLowerCase().trim();
  if (!(value > 0)) return undefined;
  if (u === "кг") return { value: value * 1000, unit: "g" };
  if (u === "г" || u === "гр") return { value, unit: "g" };
  if (u === "л") return { value: value * 1000, unit: "ml" };
  if (u === "мл") return { value, unit: "ml" };
  if (u === "шт") return { value, unit: "pcs" };
  return undefined;
}

function decodeEntities(s: string) {
  return s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&mdash;/g, "—").replace(/&deg;/g, "°");
}

export function parseArbuzProducts(json: unknown): ArbuzItem[] {
  const root = json as Raw;
  const list: unknown[] = Array.isArray(json)
    ? json
    : Array.isArray(root?.data)
      ? (root.data as unknown[])
      : Array.isArray((root?.data as Raw)?.products)
        ? ((root.data as Raw).products as unknown[])
        : [];
  const items: ArbuzItem[] = [];
  for (const r of list) {
    const o = r as Raw;
    if (!o || typeof o !== "object") continue;
    const name = decodeEntities(str(o.name)).trim();
    const actual = num(o.priceActual);
    const special = num(o.priceSpecial);
    const price = [actual, special].filter((x): x is number => !!x && x > 0).sort((a, b) => a - b)[0];
    if (!name || !price) continue;
    const prev = num(o.pricePrevious);
    const oldPrice = prev && prev > price ? prev : undefined;
    const badgeText = Array.isArray(o.badges) ? (o.badges as Raw[]).map((b) => str(b?.text)).join(" ") : "";
    const pctMatch = `${str(o.discount)} ${badgeText}`.match(/(\d{1,2})\s*%/);
    const discountPercent = oldPrice ? Math.round((1 - price / oldPrice) * 100) : pctMatch ? Number(pctMatch[1]) : undefined;
    const n = (o.nutrition ?? {}) as Raw;
    const add = (o.additionalInformation ?? {}) as Raw;
    const uri = str(o.uri);
    items.push({
      arbuzId: str(o.id),
      name,
      price,
      oldPrice,
      discountPercent,
      measure: str(o.measure),
      weight: str(o.weight),
      qty: parseQty(str(o.weight), str(o.measure)),
      nutrition: { kcal: num(n.kcal), protein: num(n.protein), fat: num(n.fats ?? n.fat), carbs: num(n.carbs) },
      available: o.isAvailable !== false,
      catalogId: str(o.catalogId) || undefined,
      catalogName: str(o.catalogName) || undefined,
      category: str(add.categoryLevel1) || undefined,
      image: str(o.image).replace("w=%w&h=%h", "w=300&h=300").replace("w=%w&amp;h=%h", "w=300&h=300") || undefined,
      url: uri.startsWith("/") ? `https://arbuz.kz${uri}` : undefined,
    });
  }
  return items;
}

/** Какой товар нашего справочника похож на товар магазина. Правила по названию: include, затем exclude. */
const RULES: [key: string, include: RegExp, exclude?: RegExp][] = [
  ["eggs", /^яйц[ао]\s+кур/i, /перепел/i],
  ["milk", /^молоко(?![а-яё])/i, /сгущ|кокос|миндал|овсян|соев|сух|шоколад|детск/i],
  ["kefir", /^кефир/i],
  ["butter", /^масло\s+сливочн/i],
  ["cheese", /^сыр(?![а-яё])(?!.*(плавл|творож|моцарел|брынз|фета|сулугун|колбас))/i],
  ["tvorog", /^творог(?![а-яё])/i, /масса|сырок|запеканк/i],
  ["smetana", /^сметана/i],
  ["yogurt", /^йогурт.*(натурал|греческ|без добав)/i],
  ["cream", /^сливки/i, /взбит|кондит|спрей/i],
  ["mozzarella", /моцарелл/i],
  ["feta", /брынз|фета/i],
  ["chicken_fillet", /филе.*(кур|цыпл|бройл)/i, /бедр|копч|варен|фарш/i],
  ["chicken_thigh", /бедр.*(кур|цыпл|бройл)/i, /копч/i],
  ["chicken_whole", /(тушка|курица|цыпл[её]нок).*(целая|тушка|бройлер)/i],
  ["turkey", /индейк.*филе|филе.*индейк/i],
  ["beef", /говядин.*(мякот|вырезк|лопатк|окорок)/i, /фарш|тушен|копч/i],
  ["beef_ground", /фарш.*говяж|говяж.*фарш/i],
  ["lamb", /баранин/i, /тушен|копч/i],
  ["sausages", /^сосиск/i],
  ["hake", /^хек/i],
  ["salmon", /(с[её]мга|лосос)/i, /копч|слабосол|сол[её]н|консерв|икр/i],
  ["tuna_can", /тунец.*(консерв|кусоч|натурал)/i],
  ["shrimp", /^креветк/i, /чипс|снек|соус/i],
  ["potato", /^картофель(?![а-яё])/i, /фри|пюре|чипс|дольк/i],
  ["onion", /^лук\s+(репчат|ж[её]лт)/i],
  ["carrot", /^морковь(?![а-яё])/i, /по-корейски|сок/i],
  ["cabbage", /^капуста\s+белокочан/i],
  ["beet", /^св[её]кл/i],
  ["tomato", /^(помидор|томат)ы?(?![а-яё])(?!.*(паста|сок|соус|сушен|вялен|консерв))/i],
  ["cucumber", /^огурц?ы?(?![а-яё])(?!.*(сол[её]н|марин|консерв))/i],
  ["bell_pepper", /перец\s+(болгар|сладк)/i],
  ["zucchini", /^кабач/i, /икра/i],
  ["eggplant", /^баклажан/i, /икра/i],
  ["pumpkin", /^тыкв/i, /семечк|сок/i],
  ["garlic", /^чеснок(?![а-яё])/i, /соус|сушен|молот/i],
  ["greens", /^(укроп|петрушк)/i],
  ["lettuce", /^салат\s+(листов|айсберг|ромэн|романо)/i],
  ["mushrooms", /^шампиньон/i, /консерв|марин/i],
  ["broccoli", /брокколи/i],
  ["spinach", /шпинат/i],
  ["veg_mix", /(овощн.*смес|смесь.*овощ)/i],
  ["chili", /перец\s+чили/i, /соус|молот/i],
  ["apple", /^яблок/i, /сок|чипс|пюре/i],
  ["banana", /^банан/i, /чипс/i],
  ["lemon", /^лимон/i, /сок|лимонад/i],
  ["berries", /ягод.*замор|замор.*ягод/i],
  ["avocado", /^авокадо/i, /масло|соус/i],
  ["rice", /^рис(?![а-яё])/i, /хлебц|лапш|бумаг/i],
  ["buckwheat", /^греч/i, /лапш|хлопь/i],
  ["oats", /^(хлопья\s+овсян|овсян.*хлопь)/i],
  ["pasta", /^(макарон|паста(?![а-яё])|рожки|перья|ракушк|спирал)/i],
  ["spaghetti", /спагетти/i],
  ["bulgur", /булгур/i],
  ["lentils", /^чечевиц/i],
  ["chickpeas", /^нут(?![а-яё])/i, /паста|хумус/i],
  ["beans_can", /фасоль.*(консерв|в томат|в собств|белая|красная)/i],
  ["corn_can", /кукуруз.*(консерв|сладк)/i, /хлопь|палочк|попкорн/i],
  ["peas_can", /горош.*(зел[её]н|консерв)/i],
  ["tomato_paste", /томатн.*паст/i],
  ["soy_sauce", /соев.*соус/i],
  ["coconut_milk", /кокосов.*молок/i],
  ["mayo", /^майонез/i],
  ["bread", /^хлеб(?![а-яё])/i, /цельнозерн|хлебц|крошк|бородин/i],
  ["bread_whole", /хлеб.*цельнозерн/i],
  ["lavash", /^лаваш/i],
  ["tortilla", /тортиль/i, /чипс/i],
  ["flour", /^мука\s+пшенич/i],
  ["sugar", /^сахар(?![а-яё])/i, /пудра|ванил|тростн/i],
  ["salt", /^соль(?![а-яё])/i],
  ["oil", /масло\s+подсолн/i],
  ["olive_oil", /масло\s+оливк/i],
  ["honey", /^м[её]д(?![а-яё])/i],
  ["paprika", /^паприка/i],
  ["black_pepper", /перец\s+ч[её]рн/i],
  ["walnuts", /гр[её]цк.*орех/i],
  ["sesame", /^кунжут/i, /масло|паста/i],
  ["tofu", /^тофу/i],
  ["dark_choc", /шоколад.*горьк/i],
];

export function matchProductKey(name: string): string | undefined {
  for (const [key, inc, exc] of RULES) if (inc.test(name) && !(exc && exc.test(name))) return key;
  return undefined;
}

/** Переводит товары магазина в цены за упаковку нашего справочника. Берёт самый дешёвый подходящий товар. */
export function arbuzToResult(items: ArbuzItem[], storeId = "arbuz"): AdapterResult & { matched: number; skipped: number } {
  const now = new Date().toISOString();
  const best = new Map<string, { price: number; oldPrice?: number }>();
  let skipped = 0;
  for (const it of items) {
    const key = it.available ? matchProductKey(it.name) : undefined;
    const product = key ? PRODUCT_MAP.get(key) : undefined;
    if (!key || !product || !it.qty || it.qty.unit !== product.unit) {
      skipped++;
      continue;
    }
    const k = product.packSize / it.qty.value;
    const price = Math.round(it.price * k);
    const oldPrice = it.oldPrice ? Math.round(it.oldPrice * k) : undefined;
    const cur = best.get(key);
    if (!cur || price < cur.price) best.set(key, { price, oldPrice });
  }
  const prices: StorePrice[] = [];
  const deals: Deal[] = [];
  for (const [productKey, b] of best) {
    prices.push({ storeId, productKey, price: b.price, oldPrice: b.oldPrice, source: "adapter", updatedAt: now });
    if (b.oldPrice && b.oldPrice > b.price)
      deals.push({
        storeId,
        productKey,
        price: b.price,
        oldPrice: b.oldPrice,
        percent: Math.round((1 - b.price / b.oldPrice) * 100),
        source: "adapter",
      });
  }
  return { prices, deals, matched: best.size, skipped };
}

/**
 * Модуль опроса Arbuz.kz. Выключен по умолчанию: магазин в robots.txt просит не опрашивать /api/.
 * Включать только с разрешения магазина: ENABLE_ARBUZ_ADAPTER=true и ARBUZ_SOURCE_URLS
 * (адреса через запятую, каждый возвращает JSON той же формы). Куки и чужие заголовки не подставляются.
 * Без опроса можно загрузить сохранённый ответ через /api/admin/import с полем "arbuz".
 */
export const arbuzAdapter: StoreAdapter = {
  storeId: "arbuz",
  disabledReason: "Выключен по умолчанию: магазин закрыл /api/ в robots.txt. Флаги ENABLE_ARBUZ_ADAPTER и ARBUZ_SOURCE_URLS.",
  enabled: () => process.env.ENABLE_ARBUZ_ADAPTER === "true" && !!process.env.ARBUZ_SOURCE_URLS,
  async fetch() {
    const urls = (process.env.ARBUZ_SOURCE_URLS ?? "")
      .split(",")
      .map((u) => u.trim())
      .filter((u) => /^https:\/\/arbuz\.kz\//.test(u));
    if (!urls.length) throw new Error("ARBUZ_SOURCE_URLS пуст или указывает не на arbuz.kz");
    const all: ArbuzItem[] = [];
    for (const url of urls) {
      const res = await fetch(url, { headers: { accept: "application/json" }, cache: "no-store" });
      if (!res.ok) throw new Error(`Arbuz ответил ${res.status} для ${url}`);
      all.push(...parseArbuzProducts(await res.json()));
    }
    const { prices, deals } = arbuzToResult(all);
    return { prices, deals };
  },
};
