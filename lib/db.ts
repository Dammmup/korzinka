import { MongoClient, type Db } from "mongodb";

declare global {
  // eslint-disable-next-line no-var
  var _mongoClientPromise: Promise<MongoClient> | undefined;
}

export const hasDb = () => Boolean(process.env.MONGODB_URI);

/** Один клиент на процесс: в Vercel функции переиспользуют соединение между вызовами. */
export async function getDb(): Promise<Db | null> {
  const uri = process.env.MONGODB_URI;
  if (!uri) return null;
  if (!global._mongoClientPromise) {
    const client = new MongoClient(uri, { maxPoolSize: 5, serverSelectionTimeoutMS: 6000 });
    global._mongoClientPromise = client.connect().then(async (c) => {
      await ensureIndexes(c.db(process.env.MONGODB_DB || "food_planner"));
      return c;
    });
    global._mongoClientPromise.catch(() => {
      global._mongoClientPromise = undefined;
    });
  }
  const client = await global._mongoClientPromise;
  return client.db(process.env.MONGODB_DB || "food_planner");
}

async function ensureIndexes(db: Db) {
  await Promise.all([
    db.collection("prices").createIndex({ storeId: 1, productKey: 1 }, { unique: true }),
    db.collection("deals").createIndex({ storeId: 1, productKey: 1 }, { unique: true }),
    db.collection("deals").createIndex({ validTo: 1 }),
    db.collection("plans").createIndex({ createdAt: -1 }),
  ]);
}

/** Безопасная обёртка: если база недоступна, приложение продолжает работать на справочнике. */
export async function tryDb(): Promise<Db | null> {
  try {
    return await getDb();
  } catch (e) {
    console.error("MongoDB недоступна, работаю на справочнике:", (e as Error).message);
    return null;
  }
}
