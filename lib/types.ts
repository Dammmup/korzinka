export type MealType = "breakfast" | "lunch" | "dinner" | "snack";
export type Unit = "g" | "ml" | "pcs";

export interface Product {
  key: string;
  name: string;
  category: string;
  packSize: number;
  unit: Unit;
  price: number; // базовая (справочная) цена за упаковку, ₸
  allergens: string[];
  dislikes: string[];
  vegan: boolean;
  kind: string;
}

/** live — загружено с сайта магазина сегодня, receipt — из чека, adapter/import — из базы, estimate — справочник */
export type PriceSource = "estimate" | "import" | "adapter" | "live" | "receipt";

export interface StorePrice {
  storeId: string;
  productKey: string;
  price: number; // цена за упаковку, ₸
  oldPrice?: number; // если есть скидка
  source: PriceSource;
  updatedAt: string;
  /** название товара в магазине или в чеке */
  sourceName?: string;
}

export interface Deal {
  storeId: string;
  productKey: string;
  price: number;
  oldPrice: number;
  percent: number;
  validTo?: string;
  demo?: boolean;
  source: PriceSource;
}

export interface Ingredient {
  key: string;
  qty: number; // на одну порцию, в единицах товара (g/ml/pcs)
}

export interface Recipe {
  id: string;
  title: string;
  emoji: string;
  meals: MealType[];
  minutes: number;
  tools: string[];
  styles: string[];
  diets: string[];
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  ingredients: Ingredient[];
  steps: string[];
  ai?: boolean;
}

export interface Pantry {
  fridge: string[];
  table: string[];
  cellar: string[];
}

export interface Profile {
  stores: string[];
  adults: number;
  kids: number;
  portions: number; // порций на один приём пищи
  meals: MealType[];
  cookDays: number[]; // 0 = понедельник
  tools: string[];
  diet: string[];
  style: string[];
  countCalories: boolean;
  kcalTarget?: number;
  allergies: string[];
  allergyOther: string;
  dislikes: string[];
  dislikeOther: string;
  pantry: Pantry;
  budget: number;
  budgetPeriod: "days" | "week";
}

export interface Slot {
  day: number; // 0..6
  meal: MealType;
  recipeId: string;
  cooked: boolean; // true: готовим в этот день, false: едим приготовленное раньше
  cookedOn: number;
}

export interface BasketLine {
  key: string;
  name: string;
  need: number;
  unit: Unit;
  packs: number;
  packSize: number;
  storeId: string;
  unitPrice: number;
  oldPrice?: number;
  total: number;
  deal: boolean;
  priceSource: StorePrice["source"];
  /** дата цены, если она не справочная */
  priceDate?: string;
}

export interface Basket {
  lines: BasketLine[];
  fromPantry: { key: string; name: string }[];
  total: number;
  byStore: Record<string, number>;
  savings: number;
  /** сколько стоила бы вся корзина в каждом выбранном магазине */
  compare?: { storeId: string; total: number; missing: number }[];
  /** почему товары разложены по магазинам именно так */
  strategy?: "single" | "split";
}

export interface Plan {
  id?: string;
  createdAt: string;
  profile: Profile;
  recipes: Recipe[];
  slots: Slot[];
  basket: Basket;
  budget: { limit: number; total: number; ok: boolean; changes: string[] };
  aiUsed: boolean;
  pricesNote: string;
}
