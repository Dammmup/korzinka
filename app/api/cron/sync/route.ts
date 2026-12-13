import { tryDb } from "@/lib/db";
import { isAdmin } from "@/lib/auth";
import { runAdapters, saveResult } from "@/lib/adapters";
import { loadLive, LIVE_STORES } from "@/lib/live";

/**
 * Ежедневно (vercel.json) загружает живые цены Arbuz и Galmart и сохраняет их в базу.
 * Без базы живые цены всё равно работают: сервер держит их в кэше 6 часов.
 * Вызов вручную: заголовок Authorization: Bearer CRON_SECRET или ADMIN_TOKEN.
 */
export async function GET(req: Request) {
  const cronOk = process.env.CRON_SECRET && req.headers.get("authorization") === `Bearer ${process.env.CRON_SECRET}`;
  if (!cronOk && !isAdmin(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const live = await loadLive(LIVE_STORES);
  const db = await tryDb();
  if (!db) return Response.json({ live: live.status, saved: false, note: "MONGODB_URI не задан: цены не сохранены в базу, но работают из кэша" });
  await saveResult(db, { prices: live.prices, deals: live.deals });
  return Response.json({ live: live.status, saved: true, adapters: await runAdapters(db) });
}
