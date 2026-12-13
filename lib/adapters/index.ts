import type { Db } from "mongodb";
import { kaspiAdapter } from "./kaspi";
import { galmartAdapter } from "./site-json";
import { arbuzAdapter } from "./arbuz";
import type { StoreAdapter, AdapterResult } from "./types";
import type { Deal, StorePrice } from "../types";

export const ADAPTERS: StoreAdapter[] = [kaspiAdapter, arbuzAdapter, galmartAdapter];

export async function saveResult(db: Db, r: AdapterResult) {
  if (r.prices.length)
    await db.collection<StorePrice>("prices").bulkWrite(
      r.prices.map((p) => ({ updateOne: { filter: { storeId: p.storeId, productKey: p.productKey }, update: { $set: p }, upsert: true } }))
    );
  if (r.deals.length)
    await db.collection<Deal>("deals").bulkWrite(
      r.deals.map((d) => ({ updateOne: { filter: { storeId: d.storeId, productKey: d.productKey }, update: { $set: d }, upsert: true } }))
    );
}

export async function runAdapters(db: Db) {
  const report: { storeId: string; status: string; prices?: number; deals?: number }[] = [];
  for (const a of ADAPTERS) {
    if (!a.enabled()) {
      report.push({ storeId: a.storeId, status: a.disabledReason });
      continue;
    }
    try {
      const r = await a.fetch();
      await saveResult(db, r);
      report.push({ storeId: a.storeId, status: "ok", prices: r.prices.length, deals: r.deals.length });
    } catch (e) {
      report.push({ storeId: a.storeId, status: `ошибка: ${(e as Error).message}` });
    }
  }
  return report;
}
