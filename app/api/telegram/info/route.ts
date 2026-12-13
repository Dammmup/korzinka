import { botConfigured, botUsername } from "@/lib/telegram";

/** Для кнопки «Отправить в Telegram»: включён ли бот и как его зовут */
export async function GET() {
  if (!botConfigured()) return Response.json({ enabled: false });
  const username = await botUsername();
  return Response.json({ enabled: Boolean(username), username }, { headers: { "cache-control": "public, max-age=300" } });
}
