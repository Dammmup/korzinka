import catalogJson from "@/data/catalog.json";
import recipesJson from "@/data/recipes.json";
import type { Product, Recipe } from "./types";

export const CATALOG_META = {
  updatedAt: catalogJson.updatedAt,
  source: catalogJson.source,
  note: catalogJson.note,
};

export const PRODUCTS: Product[] = catalogJson.products as Product[];
export const PRODUCT_MAP = new Map(PRODUCTS.map((p) => [p.key, p]));
export const RECIPES: Recipe[] = recipesJson as Recipe[];
export const RECIPE_MAP = new Map(RECIPES.map((r) => [r.id, r]));

export const ALLERGENS: { id: string; label: string; emoji: string }[] = [
  { id: "lactose", label: "Молоко, лактоза", emoji: "🥛" },
  { id: "gluten", label: "Глютен", emoji: "🌾" },
  { id: "eggs", label: "Яйца", emoji: "🥚" },
  { id: "nuts", label: "Орехи", emoji: "🥜" },
  { id: "fish", label: "Рыба", emoji: "🐟" },
  { id: "seafood", label: "Морепродукты", emoji: "🦐" },
  { id: "soy", label: "Соя", emoji: "🫘" },
  { id: "sesame", label: "Кунжут", emoji: "⚪" },
];

export const DISLIKES: { id: string; label: string; emoji: string }[] = [
  { id: "лук", label: "Лук", emoji: "🧅" },
  { id: "морковка", label: "Морковка", emoji: "🥕" },
  { id: "острое", label: "Острое", emoji: "🌶️" },
  { id: "горькое", label: "Горькое", emoji: "🥬" },
  { id: "сладкое", label: "Сладкое", emoji: "🍬" },
  { id: "перец", label: "Перец", emoji: "🫑" },
  { id: "жир", label: "Жирное", emoji: "🧈" },
  { id: "жилки", label: "Жилки", emoji: "🥩" },
  { id: "кости", label: "Кости", emoji: "🦴" },
];

/** Что обычно лежит дома, разложено по местам хранения */
export const PANTRY_OPTIONS: Record<"fridge" | "table" | "cellar", string[]> = {
  fridge: ["eggs", "milk", "kefir", "butter", "cheese", "tvorog", "smetana", "yogurt", "cream", "sausages", "chicken_fillet", "beef_ground", "greens", "lemon", "tomato", "cucumber"],
  table: ["salt", "sugar", "oil", "olive_oil", "spices", "black_pepper", "paprika", "flour", "rice", "buckwheat", "oats", "pasta", "spaghetti", "honey", "soy_sauce", "tomato_paste", "bread", "lentils"],
  cellar: ["potato", "onion", "carrot", "beet", "cabbage", "garlic", "pumpkin", "apple", "beans_can", "corn_can", "peas_can", "tuna_can"],
};

/** Продукты-«основы», которые почти всегда есть: если их нет в кладовой, всё равно покупаем мало */
export function productsAllowed(opts: { allergies: string[]; dislikes: string[]; vegan: boolean }) {
  return PRODUCTS.filter(
    (p) =>
      !p.allergens.some((a) => opts.allergies.includes(a)) &&
      !p.dislikes.some((d) => opts.dislikes.includes(d)) &&
      (!opts.vegan || p.vegan)
  );
}

/** Название без фасовки: "Зелень (укроп, петрушка), пучок 50 г" → "Зелень (укроп, петрушка)" */
export function shortLabel(name: string): string {
  const parts = name.split(", ");
  while (parts.length > 1 && /\d/.test(parts[parts.length - 1])) parts.pop();
  return parts.join(", ");
}
