import { botConfigured, botUsername, sameSecret, tg, webhookSecret } from "@/lib/telegram";

/**
 * Подключить вебхук: открыть один раз /api/telegram/setup?secret=<TELEGRAM_WEBHOOK_SECRET>.
 * Секрет не попадает в ответ.
 */
export async function GET(req: Request) {
  if (!botConfigured()) return Response.json({ ok: false, error: "В Vercel нет TELEGRAM_BOT_TOKEN или TELEGRAM_WEBHOOK_SECRET" }, { status: 503 });
  const url = new URL(req.url);
  if (!sameSecret(url.searchParams.get("secret"))) return Response.json({ ok: false, error: "Неверный secret" }, { status: 403 });
  const hook = `${url.origin}/api/telegram`;
  await tg("setWebhook", { url: hook, secret_token: webhookSecret(), allowed_updates: ["message", "callback_query"], drop_pending_updates: true });
  await tg("setMyCommands", {
    commands: [
      { command: "plan", description: "Меню на неделю" },
      { command: "list", description: "Список покупок с галочками" },
      { command: "help", description: "Что умеет бот" },
    ],
  });
  const name = await botUsername();
  return Response.json({ ok: true, webhook: hook, bot: name ? `https://t.me/${name}` : null });
}
