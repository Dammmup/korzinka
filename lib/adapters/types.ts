import type { Deal, StorePrice } from "../types";

export interface AdapterResult {
  prices: StorePrice[];
  deals: Deal[];
}

export interface StoreAdapter {
  storeId: string;
  /** включён ли модуль (обычно по переменной окружения) */
  enabled(): boolean;
  /** почему модуль выключен, для экрана статуса */
  disabledReason: string;
  fetch(): Promise<AdapterResult>;
}
