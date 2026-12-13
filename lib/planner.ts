import { PRODUCT_MAP, RECIPES, RECIPE_MAP } from "./catalog";
import type { PriceBook } from "./prices";
import { MEAL_ORDER, planDays, recipeAllowed, recipeScore } from "./rules";
import type { Basket, BasketLine, MealType, Profile, Recipe, Slot } from "./types";

/** Кандидаты для каждого приёма пищи, лучшие по ответам анкеты первыми. Если по технике ничего нет, ограничение ослабляется. */
export function candidates(pool: Recipe[], p: Profile, meal: MealType, dealKeys: Set<string>) {
  let list = pool.filter((r) => r.meals.includes(meal) && recipeAllowed(r, p, { strictTools: true }));
  if (list.length === 0) list = pool.filter((r) => r.meals.includes(meal) && recipeAllowed(r, p, { strictTools: false }));
  return list.sort((a, b) => recipeScore(b, p, dealKeys) - recipeScore(a, p, dealKeys));
}

export interface SlotOptions {
  /** цена порции блюда, ₸ */
  cost?: (r: Recipe) => number;
  /** насколько сильно экономить: 0 — только вкус, большие значения — самое дешёвое из разнообразного */
  thrift?: number;
}

/**
 * Расставляет блюда по дням готовки так, чтобы меню было разнообразным:
 * одно блюдо не готовится чаще, чем нужно, не повторяется в соседние дни готовки и в один день.
 * В дни без готовки едим приготовленное в ближайший прошлый день готовки.
 */
export function buildSlots(p: Profile, pool: Recipe[], dealKeys: Set<string>, opts: SlotOptions = {}): Slot[] {
  const days = planDays(p);
  const cook = [...p.cookDays].sort((a, b) => a - b);
  const meals = MEAL_ORDER.filter((m) => p.meals.includes(m));
  const cands = new Map(meals.map((m) => [m, candidates(pool, p, m, dealKeys)] as const));
  const distinct = new Set([...cands.values()].flat().map((r) => r.id)).size;
  const cookSlots = cook.length * meals.filter((m) => cands.get(m)!.length).length;
  // сколько раз за план можно приготовить одно блюдо, чтобы хватило на все дни готовки
  const cap = Math.max(1, Math.ceil(cookSlots / Math.max(1, distinct)));
  const thrift = opts.thrift ?? 0;
  const costCache = new Map<string, number>();
  const cost = (r: Recipe) => {
    if (!opts.cost) return 0;
    if (!costCache.has(r.id)) costCache.set(r.id, opts.cost(r));
    return costCache.get(r.id)!;
  };

  const usage = new Map<string, number>();
  const cookedOn = new Map<string, string>(); // `${day}-${meal}` -> recipeId
  const onDay = new Map<number, Set<string>>();
  for (let di = 0; di < cook.length; di++) {
    const d = cook[di];
    const today = new Set<string>();
    const prevDay = di > 0 ? onDay.get(cook[di - 1]) : undefined;
    for (const meal of meals) {
      const list = cands.get(meal)!;
      if (!list.length) continue;
      const maxCost = Math.max(1, ...list.map(cost));
      const pick = list
        .map((r, idx) => {
          const used = usage.get(r.id) ?? 0;
          let rank = (idx / Math.max(1, list.length - 1)) * 10; // насколько хорошо подходит под ответы
          rank += thrift * (cost(r) / maxCost) * 10; // насколько дорого
          rank += used * 8;
          if (used >= cap) rank += 1e6;
          if (today.has(r.id)) rank += 1e5;
          if (prevDay?.has(r.id)) rank += 5e4;
          return { r, rank };
        })
        .sort((a, b) => a.rank - b.rank)[0].r;
      usage.set(pick.id, (usage.get(pick.id) ?? 0) + 1);
      today.add(pick.id);
      cookedOn.set(`${d}-${meal}`, pick.id);
    }
    onDay.set(d, today);
  }

  const slots: Slot[] = [];
  for (const d of days) {
    const src = cook.includes(d) ? d : ([...cook].reverse().find((c) => c < d) ?? cook[cook.length - 1]);
    for (const meal of meals) {
      const id = cookedOn.get(`${src}-${meal}`);
      if (id) slots.push({ day: d, meal, recipeId: id, cooked: src === d, cookedOn: src });
    }
  }
  return slots;
}

/** Самая низкая цена упаковки среди выбранных магазинов */
function bestOffer(book: PriceBook, stores: string[], key: string) {
  let best: { storeId: string; price: number; oldPrice?: number; source: BasketLine["priceSource"]; date?: string } | null = null;
  for (const s of stores) {
    const o = book.get(s, key);
    if (o && (!best || o.price < best.price)) best = { storeId: s, ...o };
  }
  return best;
}

export function recipeCostPerPortion(r: Recipe, book: PriceBook, stores: string[], pantry: Set<string>) {
  let sum = 0;
  for (const i of r.ingredients) {
    if (pantry.has(i.key)) continue;
    const prod = PRODUCT_MAP.get(i.key);
    const o = bestOffer(book, stores, i.key);
    if (prod && o) sum += (o.price / prod.packSize) * i.qty;
  }
  return sum;
}

export function pantrySet(p: Profile) {
  return new Set([...p.pantry.fridge, ...p.pantry.table, ...p.pantry.cellar]);
}

export function buildBasket(p: Profile, slots: Slot[], recipes: Map<string, Recipe>, book: PriceBook): Basket {
  const pantry = pantrySet(p);
  const need = new Map<string, number>();
  for (const s of slots) {
    const r = recipes.get(s.recipeId);
    if (!r) continue;
    for (const i of r.ingredients) need.set(i.key, (need.get(i.key) ?? 0) + i.qty * p.portions);
  }
  const fromPantry: Basket["fromPantry"] = [];
  const keys: string[] = [];
  for (const k of need.keys()) {
    const prod = PRODUCT_MAP.get(k);
    if (!prod) continue;
    if (pantry.has(k)) fromPantry.push({ key: k, name: prod.name });
    else keys.push(k);
  }

  const stores = p.stores.length ? p.stores : ["small"];
  const lineFor = (k: string, storeId: string): BasketLine | null => {
    const prod = PRODUCT_MAP.get(k)!;
    const o = book.get(storeId, k);
    if (!o) return null;
    const qty = need.get(k)!;
    const packs = Math.max(1, Math.ceil(qty / prod.packSize - 0.05));
    return {
      key: k,
      name: prod.name,
      need: Math.round(qty * 10) / 10,
      unit: prod.unit,
      packs,
      packSize: prod.packSize,
      storeId,
      unitPrice: o.price,
      oldPrice: o.oldPrice,
      total: packs * o.price,
      deal: Boolean(o.oldPrice && o.oldPrice > o.price),
      priceSource: o.source,
      priceDate: o.date,
    };
  };

  // вариант 1: всё в одном самом выгодном магазине (магазин, где чего-то нет, проигрывает)
  let bestSingle: { storeId: string; lines: BasketLine[]; total: number; missing: number } | null = null;
  const compare: NonNullable<Basket["compare"]> = [];
  for (const s of stores) {
    const lines = keys.map((k) => lineFor(k, s)).filter((l): l is BasketLine => Boolean(l));
    const total = lines.reduce((a, l) => a + l.total, 0);
    const missing = keys.length - lines.length;
    compare.push({ storeId: s, total, missing });
    if (!bestSingle || missing < bestSingle.missing || (missing === bestSingle.missing && total < bestSingle.total))
      bestSingle = { storeId: s, lines, total, missing };
  }
  // вариант 2: каждый товар там, где дешевле
  const split = keys
    .map((k) => {
      const o = bestOffer(book, stores, k);
      return o ? lineFor(k, o.storeId) : null;
    })
    .filter((l): l is BasketLine => Boolean(l));
  const splitTotal = split.reduce((a, l) => a + l.total, 0);
  // разделять покупку по магазинам имеет смысл, только если это заметно дешевле
  const useSplit = Boolean(bestSingle && stores.length > 1 && (bestSingle.missing > 0 || splitTotal < bestSingle.total * 0.93));
  const lines = (useSplit ? split : bestSingle?.lines ?? []).sort((a, b) => a.storeId.localeCompare(b.storeId) || a.name.localeCompare(b.name));

  const byStore: Record<string, number> = {};
  let savings = 0;
  for (const l of lines) {
    byStore[l.storeId] = (byStore[l.storeId] ?? 0) + l.total;
    if (l.oldPrice && l.oldPrice > l.unitPrice) savings += (l.oldPrice - l.unitPrice) * l.packs;
  }
  compare.sort((a, b) => a.missing - b.missing || a.total - b.total);
  return {
    lines,
    fromPantry,
    total: lines.reduce((a, l) => a + l.total, 0),
    byStore,
    savings,
    compare,
    strategy: useSplit ? "split" : "single",
  };
}

/** Все блюда, из которых можно собирать план: уже выбранные (в том числе от ИИ) и библиотека. */
function budgetPool(recipes: Map<string, Recipe>) {
  const pool = new Map<string, Recipe>(RECIPES.map((r) => [r.id, r]));
  for (const [id, r] of recipes) pool.set(id, r);
  return [...pool.values()];
}

/**
 * Сверка с бюджетом. Если корзина дороже лимита, план пересобирается с растущим упором на цену,
 * но с теми же правилами разнообразия: блюда не повторяются подряд и не готовятся чаще нужного.
 */
export function fitBudget(
  p: Profile,
  slots: Slot[],
  recipes: Map<string, Recipe>,
  book: PriceBook,
  dealKeys: Set<string>
) {
  const changes: string[] = [];
  let basket = buildBasket(p, slots, recipes, book);
  if (basket.total <= p.budget) return { basket, changes };

  const pantry = pantrySet(p);
  const stores = p.stores.length ? p.stores : ["small"];
  const pool = budgetPool(recipes);
  const byId = new Map(pool.map((r) => [r.id, r]));
  const cost = (r: Recipe) => recipeCostPerPortion(r, book, stores, pantry);
  const before = new Set(slots.map((s) => s.recipeId));
  const startTotal = basket.total;

  let best = { slots, basket };
  for (const thrift of [0.5, 1, 2, 4, 8, 20, 100]) {
    const next = buildSlots(p, pool, dealKeys, { cost, thrift });
    const b = buildBasket(p, next, byId, book);
    if (b.total < best.basket.total) best = { slots: next, basket: b };
    if (b.total <= p.budget) break;
  }
  if (best.slots === slots) return { basket, changes };

  slots.splice(0, slots.length, ...best.slots);
  basket = best.basket;
  const after = new Set(slots.map((s) => s.recipeId));
  for (const id of after) if (!recipes.has(id)) recipes.set(id, byId.get(id)!);
  const removed = [...before].filter((id) => !after.has(id)).map((id) => recipes.get(id)?.title).filter(Boolean);
  const added = [...after].filter((id) => !before.has(id)).map((id) => recipes.get(id)?.title).filter(Boolean);
  if (removed.length) changes.push(`Убрал дорогие блюда: ${removed.join(", ")}`);
  if (added.length) changes.push(`Добавил подешевле: ${added.join(", ")}`);
  changes.push(`Корзина стала дешевле на ${Math.round(startTotal - basket.total).toLocaleString("ru-RU")} ₸`);
  return { basket, changes };
}

/** Самый дешёвый разнообразный план под ответы анкеты. */
export function cheapestPlan(p: Profile, book: PriceBook) {
  const pantry = pantrySet(p);
  const stores = p.stores.length ? p.stores : ["small"];
  const cost = (r: Recipe) => recipeCostPerPortion(r, book, stores, pantry);
  const slots = buildSlots(p, RECIPES, new Set(), { cost, thrift: 100 });
  return { slots, recipes: RECIPE_MAP, basket: buildBasket(p, slots, RECIPE_MAP, book) };
}

/** Минимальный бюджет: настоящая корзина самого дешёвого разнообразного плана, с округлением до упаковок. */
export function minBudget(p: Profile, book: PriceBook) {
  const { basket } = cheapestPlan(p, book);
  return Math.max(1000, Math.ceil(basket.total / 500) * 500);
}
