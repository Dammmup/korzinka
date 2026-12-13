import { timingSafeEqual } from "node:crypto";
import jsQR from "jsqr";
import jpeg from "jpeg-js";
import type { Db } from "mongodb";
import { saveResult } from "./adapters";
import { shortLabel } from "./catalog";
import { clientPrices } from "./prices";
import { readReceipt, receiptToPrices, RECEIPT_HOSTS } from "./receipt";
import { DAY_SHORT, MEAL_LABEL, MEAL_ORDER } from "./rules";
import { STORES, storeById } from "./stores";
import type { Plan, StorePrice } from "./types";

/**
 * Телеграм-бот Корзинки.
 * Переменные в Vercel: TELEGRAM_BOT_TOKEN (от @BotFather) и TELEGRAM_WEBHOOK_SECRET (любая длинная строка).
 * Подключение: открыть /api/telegram/setup?secret=<TELEGRAM_WEBHOOK_SECRET> один раз.
 */

export const botToken = () => process.env.TELEGRAM_BOT_TOKEN ?? "";
export const webhookSecret = () => process.env.TELEGRAM_WEBHOOK_SECRET ?? "";
export const botConfigured = () => Boolean(botToken() && webhookSecret());

export function sameSecret(given: string | null | undefined) {
  const s = webhookSecret();
  if (!s || !given) return false;
  const a = Buffer.from(s);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function tg<T = unknown>(method: string, body: object): Promise<T> {
  const r = await fetch(`https://api.telegram.org/bot${botToken()}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  const d = (await r.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
  if (!d.ok) throw new Error(`Telegram ${method}: ${d.description ?? r.status}`);
  return d.result as T;
}

let cachedName: string | null = null;
export async function botUsername(): Promise<string | null> {
  if (!botToken()) return null;
  if (cachedName) return cachedName;
  try {
    const me = await tg<{ username: string }>("getMe", {});
    cachedName = me.username;
    return cachedName;
  } catch {
    return null;
  }
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const tenge = (n: number) => `${Math.round(n).toLocaleString("ru-RU").replace(/ /g, " ")} ₸`;

export async function send(chatId: number, text: string, extra: object = {}) {
  // Телеграм принимает до 4096 символов в сообщении
  const parts: string[] = [];
  let cur = "";
  for (const line of text.split("\n")) {
    if ((cur + "\n" + line).length > 3900) {
      parts.push(cur);
      cur = line;
    } else cur = cur ? `${cur}\n${line}` : line;
  }
  if (cur) parts.push(cur);
  for (let i = 0; i < parts.length; i++) {
    await tg("sendMessage", { chat_id: chatId, text: parts[i], parse_mode: "HTML", disable_web_page_preview: true, ...(i === parts.length - 1 ? extra : {}) });
  }
}

/* ---------- состояние чата ---------- */

interface ChatState {
  _id: number;
  planId?: string;
  checked?: string[];
  pending?: { prices: Omit<StorePrice, "storeId">[]; seller?: string; date?: string };
  updatedAt: string;
}
const chats = (db: Db) => db.collection<ChatState>("tg_chats");
export const getChat = async (db: Db, id: number) => (await chats(db).findOne({ _id: id })) ?? { _id: id, updatedAt: "" };
export const setChat = (db: Db, id: number, patch: Partial<ChatState>) =>
  chats(db).updateOne({ _id: id }, { $set: { ...patch, updatedAt: new Date().toISOString() } }, { upsert: true });

export async function loadPlan(db: Db, id?: string): Promise<Plan | null> {
  if (!id || !/^[a-f0-9-]{6,40}$/i.test(id)) return null;
  return (await db.collection("plans").findOne({ _id: id as never }, { projection: { _id: 0 } })) as Plan | null;
}

/* ---------- тексты ---------- */

export const HELP = [
  "🧺 <b>Корзинка</b> в Telegram",
  "",
  "• В приложении на экране плана нажмите «Отправить в Telegram», и план появится здесь.",
  "• /plan покажет меню по дням, /list список покупок с галочками.",
  "• Пришлите ссылку из QR-кода чека или фото QR-кода, и я запишу настоящие цены магазина.",
].join("\n");

export function planText(plan: Plan, appUrl: string): string {
  const titles = new Map(plan.recipes.map((r) => [r.id, `${r.emoji} ${r.title}`]));
  const days = [...new Set(plan.slots.map((s) => s.day))].sort((a, b) => a - b);
  const out = [`🗓 <b>Меню на неделю</b>`];
  for (const d of days) {
    out.push("", `<b>${DAY_SHORT[d]}</b>`);
    const slots = plan.slots.filter((s) => s.day === d).sort((a, b) => MEAL_ORDER.indexOf(a.meal) - MEAL_ORDER.indexOf(b.meal));
    for (const s of slots) {
      const leftover = s.cooked ? "" : ` <i>(приготовлено в ${DAY_SHORT[s.cookedOn]})</i>`;
      out.push(`${MEAL_LABEL[s.meal]}: ${esc(titles.get(s.recipeId) ?? "блюдо")}${leftover}`);
    }
  }
  const b = plan.budget;
  out.push("", `🛒 Корзина: <b>${tenge(plan.basket.total)}</b>${b?.limit ? ` из ${tenge(b.limit)}` : ""}`);
  if (plan.id) out.push(`<a href="${appUrl}/plan/${plan.id}">Открыть план в приложении</a>`);
  return out.join("\n");
}

export function listMessage(plan: Plan, checked: Set<string>) {
  const out = [`🛒 <b>Список покупок</b> · ${tenge(plan.basket.total)}`];
  const keyboard: { text: string; callback_data: string }[][] = [];
  const stores = [...new Set(plan.basket.lines.map((l) => l.storeId))];
  for (const sid of stores) {
    const st = storeById(sid);
    out.push("", `${st?.emoji ?? ""} <b>${esc(st?.name ?? sid)}</b>`);
    const row: { text: string; callback_data: string }[] = [];
    for (const l of plan.basket.lines.filter((x) => x.storeId === sid)) {
      const done = checked.has(l.key);
      const name = shortLabel(l.name);
      const approx = l.priceSource === "estimate" ? "≈" : "";
      const line = `${done ? "✅" : "⬜"} ${esc(name)}${l.packs > 1 ? ` × ${l.packs}` : ""} · ${approx}${tenge(l.total)}`;
      out.push(done ? `<s>${line}</s>` : line);
      row.push({ text: `${done ? "✅" : "⬜"} ${name}`.slice(0, 40), callback_data: `ck:${l.key}`.slice(0, 64) });
      if (row.length === 2) keyboard.push(row.splice(0));
    }
    if (row.length) keyboard.push(row);
  }
  if (plan.basket.fromPantry?.length) out.push("", `🏠 Уже есть дома: ${esc(plan.basket.fromPantry.map((p) => shortLabel(p.name)).join(", "))}`);
  const left = plan.basket.lines.filter((l) => !checked.has(l.key)).length;
  out.push("", left ? `Осталось купить: ${left}` : "Всё куплено 🎉");
  return { text: out.join("\n"), reply_markup: { inline_keyboard: keyboard.slice(0, 50) } };
}

/* ---------- чеки ---------- */

const URL_RE = /https?:\/\/[^\s<>"]+/i;
export function receiptUrlIn(text: string): string | null {
  const m = text.match(URL_RE);
  if (!m) return null;
  try {
    return RECEIPT_HOSTS.includes(new URL(m[0]).hostname) ? m[0] : null;
  } catch {
    return null;
  }
}

/** Скачать фото из Телеграма и найти на нём QR-код */
export async function qrFromTelegramFile(fileId: string): Promise<string | null> {
  const f = await tg<{ file_path?: string; file_size?: number }>("getFile", { file_id: fileId });
  if (!f.file_path || (f.file_size ?? 0) > 8_000_000) return null;
  const r = await fetch(`https://api.telegram.org/file/bot${botToken()}/${f.file_path}`, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) return null;
  const buf = Buffer.from(await r.arrayBuffer());
  let img: { width: number; height: number; data: Uint8Array };
  try {
    img = jpeg.decode(buf, { useTArray: true, maxResolutionInMP: 40, maxMemoryUsageInMB: 512 });
  } catch {
    return null;
  }
  const code = jsQR(new Uint8ClampedArray(img.data.buffer, img.data.byteOffset, img.data.byteLength), img.width, img.height, { inversionAttempts: "attemptBoth" });
  return code?.data ?? null;
}

export async function handleReceipt(db: Db, chatId: number, url: string) {
  const r = await readReceipt(url);
  const prices = receiptToPrices(r, r.storeId ?? "magnum").map(({ storeId: _s, ...p }) => p);
  const when = r.date ? new Date(r.date).toLocaleDateString("ru-RU", { day: "numeric", month: "long", timeZone: "Asia/Almaty" }) : "";
  const lines = [`🧾 Чек${when ? ` от ${when}` : ""}${r.total ? ` на ${tenge(r.total)}` : ""}${r.seller ? `\n${esc(r.seller)}` : ""}`];
  const old = r.date && Date.now() - Date.parse(r.date) > 90 * 86400000;
  if (!prices.length) {
    lines.push("", "В этом чеке нет продуктов, которые я использую в рецептах.");
    await send(chatId, lines.join("\n"));
    return;
  }
  lines.push("", `Узнал ${prices.length}:`);
  for (const it of r.items.filter((i) => i.productKey && i.packPrice)) lines.push(`• ${esc(it.name)} → ${tenge(it.packPrice!)}`);
  if (old) {
    lines.push("", "Чек старше трёх месяцев, поэтому в расчёт эти цены уже не попадут.");
    await send(chatId, lines.join("\n"));
    return;
  }
  await setChat(db, chatId, { pending: { prices, seller: r.seller, date: r.date } });
  lines.push("", "Из какого магазина чек?");
  const kb = STORES.map((s) => ({ text: `${s.id === r.storeId ? "👉 " : ""}${s.emoji} ${s.name}`, callback_data: `rs:${s.id}` }));
  await send(chatId, lines.join("\n"), { reply_markup: { inline_keyboard: [kb.slice(0, 3), kb.slice(3)] } });
}

export async function savePending(db: Db, chatId: number, storeId: string): Promise<string> {
  const chat = await getChat(db, chatId);
  if (!chat.pending?.prices?.length) return "Этот чек уже сохранён или устарел. Пришлите его ещё раз.";
  if (!storeById(storeId)) return "Не знаю такой магазин.";
  const prices = clientPrices(chat.pending.prices.map((p) => ({ ...p, storeId })));
  await saveResult(db, { prices, deals: [] });
  await setChat(db, chatId, { pending: undefined });
  return `Сохранил цены ${storeById(storeId)!.name}: ${prices.length}. Они пойдут в следующие планы.`;
}
