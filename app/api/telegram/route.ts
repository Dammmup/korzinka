import { tryDb } from "@/lib/db";
import {
  botConfigured,
  getChat,
  handleReceipt,
  HELP,
  listMessage,
  loadPlan,
  planText,
  qrFromTelegramFile,
  receiptUrlIn,
  sameSecret,
  savePending,
  send,
  setChat,
  tg,
} from "@/lib/telegram";

export const maxDuration = 30;

interface TgMessage {
  chat: { id: number; type: string };
  text?: string;
  caption?: string;
  photo?: { file_id: string; file_size?: number; width: number }[];
  document?: { file_id: string; mime_type?: string; file_size?: number };
}
interface TgUpdate {
  message?: TgMessage;
  callback_query?: { id: string; data?: string; message?: { chat: { id: number }; message_id: number } };
}

/** Вебхук Телеграма. Телеграм подписывает запросы секретом из TELEGRAM_WEBHOOK_SECRET. */
export async function POST(req: Request) {
  if (!botConfigured()) return new Response("bot not configured", { status: 503 });
  if (!sameSecret(req.headers.get("x-telegram-bot-api-secret-token"))) return new Response("forbidden", { status: 403 });
  const u = (await req.json().catch(() => ({}))) as TgUpdate;
  const appUrl = new URL(req.url).origin;
  try {
    if (u.callback_query) await onCallback(u.callback_query, appUrl);
    else if (u.message) await onMessage(u.message, appUrl);
  } catch (e) {
    console.error("telegram:", (e as Error).message);
    const chatId = u.message?.chat.id ?? u.callback_query?.message?.chat.id;
    if (chatId) await send(chatId, `Не получилось: ${(e as Error).message.slice(0, 200)}`).catch(() => {});
  }
  // Телеграму всегда отвечаем 200, иначе он будет повторять запрос
  return Response.json({ ok: true });
}

async function onMessage(m: TgMessage, appUrl: string) {
  const chatId = m.chat.id;
  const raw = (m.text ?? m.caption ?? "").trim();
  // в группах команды приходят как /plan@имя_бота
  const text = raw.replace(/^(\/\w+)@\w+/, "$1");
  const db = await tryDb();
  if (!db) {
    await send(chatId, "База приложения сейчас недоступна, попробуйте позже.");
    return;
  }

  if (text.startsWith("/start")) {
    const planId = text.split(/\s+/)[1];
    const plan = await loadPlan(db, planId);
    if (plan) {
      await setChat(db, chatId, { planId, checked: [] });
      await send(chatId, planText(plan, appUrl));
      const list = listMessage(plan, new Set());
      await send(chatId, list.text, { reply_markup: list.reply_markup });
    } else await send(chatId, HELP);
    return;
  }
  if (text === "/help") return send(chatId, HELP);
  if (text === "/plan" || text === "/list") {
    const chat = await getChat(db, chatId);
    const plan = await loadPlan(db, chat.planId);
    if (!plan) return send(chatId, "Пока нет плана. Откройте план в приложении и нажмите «Отправить в Telegram».");
    if (text === "/plan") return send(chatId, planText(plan, appUrl));
    const list = listMessage(plan, new Set(chat.checked ?? []));
    return send(chatId, list.text, { reply_markup: list.reply_markup });
  }

  const url = receiptUrlIn(text);
  if (url) return handleReceipt(db, chatId, url);

  const photo = m.photo?.length ? [...m.photo].sort((a, b) => b.width - a.width)[0] : undefined;
  const fileId = photo?.file_id ?? (m.document?.mime_type === "image/jpeg" ? m.document.file_id : undefined);
  if (fileId) {
    await tg("sendChatAction", { chat_id: chatId, action: "typing" }).catch(() => {});
    const qr = await qrFromTelegramFile(fileId);
    const found = qr ? receiptUrlIn(qr) : null;
    if (found) return handleReceipt(db, chatId, found);
    return send(chatId, qr ? "На фото QR-код, но это не ссылка на чек." : "Не нашёл QR-код на фото. Сфотографируйте его ближе и ровнее или пришлите ссылку из QR.");
  }
  if (m.document) return send(chatId, "Фото чека пришлите как обычное фото или в формате JPEG.");
  return send(chatId, HELP);
}

async function onCallback(q: NonNullable<TgUpdate["callback_query"]>, appUrl: string) {
  const chatId = q.message?.chat.id;
  const data = q.data ?? "";
  const db = await tryDb();
  if (!chatId || !db) return tg("answerCallbackQuery", { callback_query_id: q.id });

  if (data.startsWith("rs:")) {
    const msg = await savePending(db, chatId, data.slice(3));
    await tg("answerCallbackQuery", { callback_query_id: q.id, text: msg.slice(0, 190) });
    await tg("editMessageReplyMarkup", { chat_id: chatId, message_id: q.message!.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
    return send(chatId, msg);
  }
  if (data.startsWith("ck:")) {
    const key = data.slice(3);
    const chat = await getChat(db, chatId);
    const plan = await loadPlan(db, chat.planId);
    if (!plan) return tg("answerCallbackQuery", { callback_query_id: q.id, text: "План не найден" });
    const checked = new Set(chat.checked ?? []);
    if (checked.has(key)) checked.delete(key);
    else checked.add(key);
    await setChat(db, chatId, { checked: [...checked] });
    const list = listMessage(plan, checked);
    await tg("editMessageText", {
      chat_id: chatId,
      message_id: q.message!.message_id,
      text: list.text,
      parse_mode: "HTML",
      reply_markup: list.reply_markup,
    }).catch(() => {});
    return tg("answerCallbackQuery", { callback_query_id: q.id });
  }
  void appUrl;
  return tg("answerCallbackQuery", { callback_query_id: q.id });
}
