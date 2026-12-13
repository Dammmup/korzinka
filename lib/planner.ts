import { PRODUCT_MAP, RECIPES } from "./catalog";
import type { PriceBook } from "./prices";
import { MEAL_LABEL, planDays, recipeAllowed, recipeScore } from "./rules";
import type { Basket, BasketLine, MealType, Profile, Recipe, Slot } from "./types";

/** Кандидаты для каждого приёма пищи; если по инструментам ничего не нашлось, ограничение ослабляется. */
export function candidates(pool: Recipe[], p: Profile, meal: MealType, dealKeys: Set<string>, keepOrder = false) {
  let list = pool.filter((r) => r.meals.includes(meal) && recipeAllowed(r, p, { strictTools: true }));
  if (list.length === 0) list = pool.filter((r) => r.meals.includes(meal) && recipeAllowed(r, p, { strictTools: false }));
  return keepOrder ? list : list.sort((a, b) => recipeScore(b, p, dealKeys) - recipeScore(a, p, dealKeys));
}

/** Расставляет рецепты по дням. В дни без готовки едим то, что приготовили в ближайший прошлый день готовки. */
export function buildSlots(p: Profile, pool: Recipe[], dealKeys: Set<string>, keepOrder = false): Slot[] {
  const days = planDays(p);
  const cook = [...p.cookDays].sort((a, b) => a - b);
  const slots: Slot[] = [];
  const usage = new Map<string, number>();
  const usedOnDay = new Map<number, Set<string>>();
  for (const meal of p.meals) {
    const cands = candidates(pool, p, meal, dealKeys, keepOrder);
    if (!cands.length) continue;
    const cookedRecipe = new Map<number, string>();
    let last = "";
    for (const d of cook) {
      const today = usedOnDay.get(d) ?? new Set<string>();
      // берём хорошо подходящее блюдо, которое реже всего встречалось и не стоит в этот день в другом приёме пищи
      const pick =
        cands
          .map((r, idx) => ({ r, rank: idx + (usage.get(r.id) ?? 0) * 3 + (r.id === last ? 50 : 0) + (today.has(r.id) ? 100 : 0) }))
          .sort((a, b) => a.rank - b.rank)[0].r;
      cookedRecipe.set(d, pick.id);
      usage.set(pick.id, (usage.get(pick.id) ?? 0) + 1);
      today.add(pick.id);
      usedOnDay.set(d, today);
      last = pick.id;
    }
    for (const d of days) {
      if (cook.includes(d)) {
        slots.push({ day: d, meal, recipeId: cookedRecipe.get(d)!, cooked: true, cookedOn: d });
      } else {
        const prev = [...cook].reverse().find((c) => c < d) ?? cook[cook.length - 1];
        slots.push({ day: d, meal, recipeId: cookedRecipe.get(prev)!, cooked: false, cookedOn: prev });
      }
    }
  }
  return slots.sort((a, b) => a.day - b.day);
}

/** Самая низкая цена упаковки среди выбранных магазинов */
function bestOffer(book: PriceBook, stores: string[], key: string) {
  let best: { storeId: string; price: number; oldPrice?: number; source: BasketLine["priceSource"] } | null = null;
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
    };
  };

  // вариант 1: всё в одном самом выгодном магазине
  let bestSingle: { storeId: string; lines: BasketLine[]; total: number } | null = null;
  for (const s of stores) {
    const lines = keys.map((k) => lineFor(k, s)).filter((l): l is BasketLine => Boolean(l));
    const total = lines.reduce((a, l) => a + l.total, 0);
    if (!bestSingle || total < bestSingle.total) bestSingle = { storeId: s, lines, total };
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
  const useSplit = bestSingle && stores.length > 1 && splitTotal < bestSingle.total * 0.93;
  const lines = (useSplit ? split : bestSingle?.lines ?? []).sort((a, b) => a.storeId.localeCompare(b.storeId) || a.name.localeCompare(b.name));

  const byStore: Record<string, number> = {};
  let savings = 0;
  for (const l of lines) {
    byStore[l.storeId] = (byStore[l.storeId] ?? 0) + l.total;
    if (l.oldPrice && l.oldPrice > l.unitPrice) savings += (l.oldPrice - l.unitPrice) * l.packs;
  }
  return { lines, fromPantry, total: lines.reduce((a, l) => a + l.total, 0), byStore, savings };
}

/**
 * Сверка с бюджетом: пока корзина дороже лимита, меняем самое дорогое блюдо
 * на более дешёвое подходящее из общей библиотеки.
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
  const pantry = pantrySet(p);
  const stores = p.stores.length ? p.stores : ["small"];
  const cost = (r: Recipe) => recipeCostPerPortion(r, book, stores, pantry);
  const tried = new Set<string>();

  for (let iter = 0; iter < 14 && basket.total > p.budget; iter++) {
    const used = [...new Set(slots.map((s) => s.recipeId))].map((id) => recipes.get(id)!).filter((r) => !tried.has(r.id));
    if (!used.length) break;
    const weight = (r: Recipe) => cost(r) * slots.filter((s) => s.recipeId === r.id).length;
    const worst = used.sort((a, b) => weight(b) - weight(a))[0];
    tried.add(worst.id);
    const meal = slots.find((s) => s.recipeId === worst.id)!.meal;
    const alt = candidates(RECIPES, p, meal, dealKeys)
      .filter((r) => r.id !== worst.id && cost(r) < cost(worst) * 0.9)
      .sort((a, b) => cost(a) - cost(b))[0];
    if (!alt) continue;
    recipes.set(alt.id, alt);
    const diff = Math.round((cost(worst) - cost(alt)) * p.portions);
    for (const s of slots) if (s.recipeId === worst.id) s.recipeId = alt.id;
    changes.push(`${MEAL_LABEL[meal]}: «${worst.title}» заменил на «${alt.title}», порция дешевле примерно на ${diff} ₸`);
    basket = buildBasket(p, slots, recipes, book);
  }
  if (basket.total > p.budget) {
    // жадная замена не помогла: берём самый дешёвый вариант меню целиком
    const cheap = cheapestPlan(p, book);
    if (cheap.basket.total < basket.total) {
      slots.splice(0, slots.length, ...cheap.slots);
      recipes.clear();
      cheap.recipes.forEach((r, id) => recipes.set(id, r));
      basket = cheap.basket;
      changes.length = 0;
      changes.push("Меню целиком перестроено на самые бюджетные подходящие блюда");
    }
  }
  return { basket, changes };
}

/** Самый дешёвый план: по три самых дешёвых подходящих блюда на приём пищи. */
export function cheapestPlan(p: Profile, book: PriceBook) {
  const pantry = pantrySet(p);
  const stores = p.stores.length ? p.stores : ["small"];
  const costs = new Map<string, number>();
  const cost = (r: Recipe) => {
    if (!costs.has(r.id)) costs.set(r.id, recipeCostPerPortion(r, book, stores, pantry));
    return costs.get(r.id)!;
  };
  const pool: Recipe[] = [];
  for (const meal of p.meals) {
    const cheap = candidates(RECIPES, p, meal, new Set())
      .sort((a, b) => cost(a) - cost(b))
      .slice(0, 3);
    pool.push(...cheap.map((r) => ({ ...r, id: `${r.id}`, meals: [meal] })));
  }
  const slots = buildSlots(p, pool, new Set(), true);
  const recipes = new Map<string, Recipe>();
  for (const r of pool) recipes.set(r.id, { ...(recipes.get(r.id) ?? r), meals: [...new Set([...(recipes.get(r.id)?.meals ?? []), ...r.meals])] });
  return { slots, recipes, basket: buildBasket(p, slots, recipes, book) };
}

/** Минимальный бюджет: настоящая корзина самого дешёвого плана, с округлением до упаковок. */
export function minBudget(p: Profile, book: PriceBook) {
  const dealKeys = new Set(book.deals.map((d) => d.productKey));
  const slots = buildSlots(p, RECIPES, dealKeys);
  const recipes = new Map(RECIPES.map((r) => [r.id, r]));
  // бюджет 1 ₸ заставляет алгоритм заменить всё, что можно, и сравнить с самым дешёвым меню
  const { basket } = fitBudget({ ...p, budget: 1 }, slots, recipes, book, dealKeys);
  return Math.max(1000, Math.ceil(basket.total / 500) * 500);
}
