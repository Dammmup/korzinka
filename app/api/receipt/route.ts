import { readReceipt, receiptToPrices } from "@/lib/receipt";
import { tryDb } from "@/lib/db";
import { storeById } from "@/lib/stores";
import { saveResult } from "@/lib/adapters";
import { clientPrices } from "@/lib/prices";
import { rateLimit } from "@/lib/ratelimit";

export const maxDuration = 30;

/**
 * POST {url} — прочитать чек по ссылке из QR-кода.
 * POST {save: true, storeId, prices} — сохранить цены из чека в базу (если она подключена).
 */
export async function POST(req: Request) {
  if (!rateLimit(req, 20)) return Response.json({ error: "Слишком много чеков подряд, попробуйте через минуту" }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  if (body?.save) {
    const storeId = String(body.storeId ?? "");
    if (!storeById(storeId)) return Response.json({ error: "Не выбран магазин" }, { status: 400 });
    const prices = clientPrices(Array.isArray(body.prices) ? body.prices.map((p: object) => ({ ...p, storeId })) : []);
    const db = await tryDb();
    if (!db) return Response.json({ saved: false, count: prices.length });
    await saveResult(db, { prices, deals: [] });
    return Response.json({ saved: true, count: prices.length });
  }
  if (typeof body?.url !== "string" || body.url.length > 600) return Response.json({ error: "Нужна ссылка из QR-кода чека" }, { status: 400 });
  try {
    const receipt = await readReceipt(body.url);
    const prices = receiptToPrices(receipt, receipt.storeId ?? "");
    return Response.json({ receipt, prices });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 422 });
  }
}

/** GET ?url=… — то же чтение чека, удобно проверить ссылку в браузере */
export async function GET(req: Request) {
  if (!rateLimit(req, 20)) return Response.json({ error: "Слишком много чеков подряд, попробуйте через минуту" }, { status: 429 });
  const url = new URL(req.url).searchParams.get("url") ?? "";
  if (!url || url.length > 600) return Response.json({ error: "Нужна ссылка из QR-кода чека: ?url=…" }, { status: 400 });
  try {
    const receipt = await readReceipt(url);
    return Response.json({ receipt, prices: receiptToPrices(receipt, receipt.storeId ?? "") });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 422 });
  }
}
