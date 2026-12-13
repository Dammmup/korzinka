import type { StoreAdapter } from "./types";

/**
 * Kaspi API продавца (X-Auth-Token) отдаёт товары и заказы только вашего собственного магазина.
 * Цен Magnum и других магазинов в нём нет, поэтому модуль подходит, только если вы сами продаёте продукты на Kaspi.
 * Сопоставление ваших SKU с ключами справочника задаётся в KASPI_SKU_MAP (JSON: {"SKU123":"milk"}).
 */
export const kaspiAdapter: StoreAdapter = {
  storeId: "magnum",
  disabledReason: "Нет KASPI_API_TOKEN. API продавца Kaspi показывает только товары вашего магазина.",
  enabled: () => Boolean(process.env.KASPI_API_TOKEN && process.env.KASPI_SKU_MAP),
  async fetch() {
    // Точный адрес списка товаров зависит от вашего доступа к Kaspi. Укажите его в KASPI_OFFERS_URL.
    const url = process.env.KASPI_OFFERS_URL;
    if (!url) return { prices: [], deals: [] };
    const res = await fetch(url, {
      headers: { "X-Auth-Token": process.env.KASPI_API_TOKEN!, Accept: "application/vnd.api+json" },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Kaspi ответил ${res.status}`);
    const body = (await res.json()) as { data?: { attributes?: { sku?: string; price?: number } }[] };
    const map = JSON.parse(process.env.KASPI_SKU_MAP || "{}") as Record<string, string>;
    const now = new Date().toISOString();
    const prices = (body.data ?? [])
      .map((d) => d.attributes)
      .filter((a): a is { sku: string; price: number } => Boolean(a?.sku && a?.price && map[a.sku]))
      .map((a) => ({ storeId: "magnum", productKey: map[a.sku], price: a.price, source: "adapter" as const, updatedAt: now }));
    return { prices, deals: [] };
  },
};
