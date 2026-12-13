// Загружает справочные цены в MongoDB для всех магазинов (source: "estimate").
// Запуск: MONGODB_URI=... npm run seed
import { MongoClient } from "mongodb";
import { readFile } from "node:fs/promises";

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error("Задайте MONGODB_URI");
  process.exit(1);
}
const catalog = JSON.parse(await readFile(new URL("../data/catalog.json", import.meta.url), "utf8"));
const stores = { magnum: 0.96, small: 1.0, arbuz: 1.07, galmart: 1.18, anvar: 0.94 };
const client = await MongoClient.connect(uri);
const db = client.db(process.env.MONGODB_DB || "food_planner");
await db.collection("prices").createIndex({ storeId: 1, productKey: 1 }, { unique: true });
await db.collection("products").createIndex({ key: 1 }, { unique: true });
await db.collection("products").bulkWrite(
  catalog.products.map((p) => ({ updateOne: { filter: { key: p.key }, update: { $set: p }, upsert: true } }))
);
console.log(`Товаров в справочнике: ${catalog.products.length}`);
console.log("Цены магазинов не записываю: без реальных данных приложение само считает примерные цены.");
await client.close();
