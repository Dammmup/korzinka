import { tryDb } from "@/lib/db";
import { isAdmin } from "@/lib/auth";
import { runAdapters } from "@/lib/adapters";

/** Запуск модулей магазинов. Вызывать вручную или по расписанию с заголовком Authorization: Bearer ADMIN_TOKEN. */
export async function GET(req: Request) {
  const cronOk = process.env.CRON_SECRET && req.headers.get("authorization") === `Bearer ${process.env.CRON_SECRET}`;
  if (!cronOk && !isAdmin(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const db = await tryDb();
  if (!db) return Response.json({ error: "MONGODB_URI не задан" }, { status: 500 });
  return Response.json({ report: await runAdapters(db) });
}
