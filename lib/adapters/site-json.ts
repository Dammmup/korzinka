import type { StoreAdapter } from "./types";

/**
 * Модуль для Galmart. Магазин в robots.txt просит не опрашивать /api/,
 * поэтому модуль выключен по умолчанию и не содержит запросов к API.
 * Разбор ответа будет дописан по образцу JSON. Arbuz вынесен в arbuz.ts.
 */
function disabledSiteAdapter(storeId: string, envFlag: string): StoreAdapter {
  return {
    storeId,
    disabledReason: `Выключен: магазин закрыл /api/ в robots.txt. Флаг ${envFlag}.`,
    enabled: () => process.env[envFlag] === "true",
    async fetch() {
      throw new Error(`Модуль ${storeId} ещё не настроен: нужен образец ответа и разрешение магазина.`);
    },
  };
}

export const galmartAdapter = disabledSiteAdapter("galmart", "ENABLE_GALMART_ADAPTER");
