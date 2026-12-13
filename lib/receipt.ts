import { matchProductKey, parseQty } from "./adapters/arbuz";
import { PRODUCT_MAP } from "./catalog";
import type { StorePrice } from "./types";
import tls from "node:tls";
import https from "node:https";
import { X509Certificate } from "node:crypto";

/**
 * Чтение фискальных чеков Казахстана по ссылке из QR-кода.
 * QR ведёт на сайт оператора фискальных данных (ОФД) с параметрами i (номер чека), f (рег. номер кассы),
 * s (сумма), t (дата и время). Поддержаны:
 *  - consumer.oofd.kz (Казахтелеком): JSON по адресу /api/consumer-proxy/api/tickets/get-by-url
 *  - ofd1.kz (Транстелеком): HTML-фрагмент с параметрами fragment=1&captcha_skip=1
 *  - остальные ОФД из списка: пробуем прочитать страницу и найти строки «цена x кол-во = сумма»
 */

export const RECEIPT_HOSTS = [
  "consumer.oofd.kz",
  "ofd1.kz",
  "www.ofd1.kz",
  "consumer.kofd.kz",
  "cabinet.kofd.kz",
  "kofd.kz",
  "consumer.wofd.kz",
  "wofd.kz",
  "ofd.webkassa.kz",
];

export interface ReceiptItem {
  name: string;
  price: number; // цена за единицу из чека
  qty: number;
  unit: string; // шт, кг, л…
  sum: number;
  productKey?: string;
  /** цена упаковки нашего справочника, посчитанная из цены в чеке */
  packPrice?: number;
}

export interface Receipt {
  ofd: string;
  url: string;
  date?: string;
  seller?: string;
  storeId?: string;
  total?: number;
  items: ReceiptItem[];
  /** для проверки формата: какие поля были у строки товара */
  debugKeys?: string[];
}

const STORE_PATTERNS: [string, RegExp][] = [
  ["magnum", /magnum|магнум/i],
  ["small", /\bsmall\b|смолл|смол(?![а-яё])/i],
  ["anvar", /anvar|анвар/i],
  ["galmart", /galmart|галмарт/i],
  ["arbuz", /arbuz|арбуз/i],
];

export function detectStore(text: string): string | undefined {
  for (const [id, re] of STORE_PATTERNS) if (re.test(text)) return id;
  return undefined;
}

export function checkReceiptUrl(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new Error("Это не ссылка. Наведите камеру на QR-код чека или вставьте ссылку из него.");
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("Нужна ссылка вида https://…");
  u.protocol = "https:";
  if (!RECEIPT_HOSTS.includes(u.hostname)) throw new Error(`Этот чек ведёт на ${u.hostname}. Пока я читаю чеки ОФД Казахтелеком (oofd.kz), Транстелеком (ofd1.kz), КОФД и ВОФД.`);
  return u;
}

/** "20220419T214746" → ISO */
export function parseT(t: string | null): string | undefined {
  const m = t?.match(/^(\d{4})(\d{2})(\d{2})T?(\d{2})(\d{2})(\d{2})?/);
  if (!m) return undefined;
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] ?? "00"}+05:00`;
}

const UA = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Mobile Safari/537.36";

/**
 * Некоторые сайты ОФД отдают неполную цепочку сертификатов (без промежуточного).
 * Браузеры в таком случае сами скачивают промежуточный сертификат по адресу из поля AIA, Node этого не делает.
 * Делаем так же: читаем адрес из сертификата сайта (ничего не отправляя), скачиваем промежуточный сертификат
 * и повторяем запрос с полной проверкой цепочки до доверенных корневых сертификатов.
 */
const extraCa = new Map<string, string>();

function issuerUrl(host: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    const s = tls.connect({ host, port: 443, servername: host, rejectUnauthorized: false }, () => {
      const c = s.getPeerCertificate();
      s.end();
      const ia = (c.infoAccess as Record<string, string[]> | undefined)?.["CA Issuers - URI"]?.[0];
      resolve(ia);
    });
    s.setTimeout(8000, () => (s.destroy(), resolve(undefined)));
    s.on("error", () => resolve(undefined));
  });
}

async function intermediateFor(host: string): Promise<string | undefined> {
  if (extraCa.has(host)) return extraCa.get(host);
  const url = await issuerUrl(host);
  if (!url || !/^https?:\/\//.test(url)) return undefined;
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!res.ok) return undefined;
  const buf = Buffer.from(await res.arrayBuffer());
  const pem = new X509Certificate(buf).toString();
  extraCa.set(host, pem);
  return pem;
}

function httpsGet(url: string, headers: Record<string, string>, ca?: string): Promise<{ status: number; location?: string; type: string; text: string }> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      { method: "GET", headers: { ...headers, "accept-encoding": "identity" }, ca: ca ? [...tls.rootCertificates, ca] : undefined, timeout: 12000 },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () =>
          resolve({ status: res.statusCode ?? 0, location: res.headers.location, type: String(res.headers["content-type"] ?? ""), text: Buffer.concat(chunks).toString("utf8") })
        );
        res.on("error", reject);
      }
    );
    req.on("timeout", () => req.destroy(Object.assign(new Error("timeout"), { code: "TIMEOUT" })));
    req.on("error", reject);
    req.end();
  });
}

const CHAIN_ERRORS = new Set(["UNABLE_TO_VERIFY_LEAF_SIGNATURE", "UNABLE_TO_GET_ISSUER_CERT_LOCALLY", "UNABLE_TO_GET_ISSUER_CERT"]);

async function get(url: string, headers: Record<string, string> = {}, hops = 0): Promise<{ url: string; text: string; type: string }> {
  const host = new URL(url).hostname;
  const h = { "user-agent": UA, "accept-language": "ru", ...headers };
  let res: Awaited<ReturnType<typeof httpsGet>>;
  try {
    res = await httpsGet(url, h, extraCa.get(host));
  } catch (e) {
    const code = (e as { code?: string }).code ?? "";
    if (!CHAIN_ERRORS.has(code)) throw new Error(code === "TIMEOUT" ? "сайт чека не ответил за 12 секунд" : `не удалось связаться с сайтом чека (${code || (e as Error).message})`);
    const ca = await intermediateFor(host).catch(() => undefined);
    if (!ca) throw new Error(`у сайта чека неполный сертификат, и недостающую часть скачать не удалось (${code})`);
    try {
      res = await httpsGet(url, h, ca);
    } catch (e2) {
      throw new Error(`не удалось проверить сертификат сайта чека (${(e2 as { code?: string }).code ?? (e2 as Error).message})`);
    }
  }
  if (res.status >= 300 && res.status < 400) {
    if (!res.location || hops > 3) throw new Error("сайт чека перенаправил слишком много раз");
    const next = new URL(res.location, url);
    if (!RECEIPT_HOSTS.includes(next.hostname) || next.protocol !== "https:") throw new Error(`сайт чека перенаправил на ${next.hostname}`);
    return get(next.toString(), headers, hops + 1);
  }
  if (res.status < 200 || res.status >= 300) throw new Error(`сайт чека ответил ${res.status}`);
  return { url, text: res.text, type: res.type };
}

type Raw = Record<string, unknown>;
const num = (v: unknown) => {
  if (typeof v === "number") return v;
  if (typeof v !== "string") return undefined;
  const n = Number(v.replace(/\s| /g, "").replace(",", ".").replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? n : undefined;
};

/** {a:{b:1}} → {"a.b":1}, два уровня */
function flat(o: Raw, prefix = "", out: Raw = {}, depth = 0): Raw {
  for (const [k, v] of Object.entries(o)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v) && depth < 2) flat(v as Raw, key, out, depth + 1);
    else out[key] = v;
  }
  return out;
}

function pickStr(f: Raw, re: RegExp, not?: RegExp): string | undefined {
  return pick(f, re, "string", not) as string | undefined;
}
function pickNum(f: Raw, re: RegExp): number | undefined {
  return pick(f, re, "number") as number | undefined;
}
const pick = (f: Raw, re: RegExp, kind: "string" | "number", not?: RegExp): string | number | undefined => {
  for (const [k, v] of Object.entries(f)) {
    const last = k.split(".").pop()!;
    if (!re.test(last) || (not && not.test(k))) continue;
    if (kind === "string" && typeof v === "string" && v.trim()) return v.trim();
    if (kind === "number") {
      const n = num(v);
      if (n != null) return n;
    }
  }
  return undefined;
};

/** Строки товаров в JSON неизвестной формы: массив объектов, у которых есть название и цена или сумма. */
export function itemsFromJson(json: unknown): { items: ReceiptItem[]; keys: string[] } {
  let best: { items: ReceiptItem[]; keys: string[] } = { items: [], keys: [] };
  const visit = (x: unknown, depth: number) => {
    if (depth > 8 || !x || typeof x !== "object") return;
    if (Array.isArray(x)) {
      const rows = x.filter((r) => r && typeof r === "object" && !Array.isArray(r)) as Raw[];
      if (rows.length) {
        const items: ReceiptItem[] = [];
        let keys: string[] = [];
        for (const r of rows) {
          const f = flat(r);
          const name = pickStr(f, /name|title|наимен|commodity|goods|product|description/i, /unit|measure|tax|section|group/i);
          const price = pickNum(f, /^(price|unitPrice|unit_price|cost|pricePerUnit)$/i);
          const qty = pickNum(f, /^(quantity|qty|count|amount)$/i);
          const sum = pickNum(f, /^(sum|total|totalSum|total_sum|fullSum|full_sum|cost_total|summa)$/i);
          const unitNum = pickNum(f, /unit|measure/i);
          const rawUnit = pickStr(f, /unit|measure/i) ?? (unitNum != null ? String(unitNum) : "");
          const unit = ({ "166": "кг", "112": "л", "796": "шт", "0": "" } as Record<string, string>)[rawUnit] ?? rawUnit;
          if (!name || !(price || sum)) continue;
          const q = qty && qty > 0 ? qty : 1;
          const p = price && price > 0 ? price : (sum ?? 0) / q;
          // некоторые ОФД хранят суммы в тиынах (×100)
          items.push({ name, price: p, qty: q, unit: unit.toLowerCase(), sum: sum ?? Math.round(p * q * 100) / 100 });
          if (!keys.length) keys = Object.keys(f);
        }
        if (items.length > best.items.length) best = { items, keys };
      }
      for (const r of x) visit(r, depth + 1);
      return;
    }
    for (const v of Object.values(x as Raw)) visit(v, depth + 1);
  };
  visit(json, 0);
  return best;
}

const decode = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;| /g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/\s+/g, " ")
    .trim();

/** "1 081.00 x 0.532 кг = 575.00" */
const LINE_RE = /([\d\s]+[.,]\d{1,2})\s*[xх×*]\s*([\d.,]+)\s*([а-яёa-z.]*)\s*=\s*([\d\s]+[.,]\d{1,2})/i;

/** Строки товаров в HTML (ofd1.kz и похожие): название, затем «цена x кол-во ед = сумма». */
export function itemsFromHtml(html: string): ReceiptItem[] {
  const items: ReceiptItem[] = [];
  const lis = html.match(/<li[\s\S]*?<\/li>/gi) ?? [];
  for (const li of lis) {
    const nameM = li.match(/<span[^>]*class="[^"]*wb-all[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
    const body = li.match(/class="[^"]*ready_ticket__item[^"]*"[^>]*>([\s\S]*?)(?:<\/li>|$)/i);
    const text = decode(body ? body[1] : li);
    const m = text.match(LINE_RE);
    if (!m) continue;
    const name = decode(nameM ? nameM[1] : li.split(m[0])[0] ?? "").replace(/^\d+\.\s*/, "");
    const price = num(m[1]);
    const qty = num(m[2]);
    const sum = num(m[4]);
    if (!name || !price || !qty || sum == null) continue;
    items.push({ name: name.slice(0, 160), price, qty, unit: m[3].replace(/\.$/, "").toLowerCase(), sum });
  }
  if (items.length) return items;
  // запасной путь: строки текста подряд, название в предыдущей строке
  const lines = html
    .replace(/<(br|\/p|\/div|\/tr|\/li)[^>]*>/gi, "\n")
    .split("\n")
    .map(decode)
    .filter(Boolean);
  for (let i = 1; i < lines.length; i++) {
    const m = lines[i].match(LINE_RE);
    if (!m) continue;
    const before = lines[i].slice(0, m.index).trim();
    const name = (before.length > 2 ? before : lines[i - 1]).replace(/^\d+\.\s*/, "");
    const price = num(m[1]);
    const qty = num(m[2]);
    const sum = num(m[4]);
    if (name && price && qty && sum != null) items.push({ name: name.slice(0, 160), price, qty, unit: m[3].toLowerCase(), sum });
  }
  return items;
}

function sellerFromJson(json: unknown): string | undefined {
  const f = json && typeof json === "object" ? flat(json as Raw, "", {}, 0) : {};
  const deep = (x: unknown): string | undefined => {
    if (!x || typeof x !== "object") return undefined;
    for (const [k, v] of Object.entries(x as Raw)) {
      if (typeof v === "string" && /org|seller|company|taxpayer|retail|shop|store|kkm.*name|point/i.test(k) && /name|title/i.test(k) && v.length > 1) return v;
      if (v && typeof v === "object" && !Array.isArray(v)) {
        const r = deep(v);
        if (r) return r;
      }
    }
    return undefined;
  };
  return deep(json) ?? (typeof f.orgTitle === "string" ? f.orgTitle : undefined);
}

/** Цена упаковки справочника из строки чека */
export function toPackPrice(it: ReceiptItem): { key: string; price: number } | undefined {
  const key = matchProductKey(it.name);
  const prod = key ? PRODUCT_MAP.get(key) : undefined;
  if (!key || !prod) return undefined;
  // коды единиц ОКЕИ: 166 кг, 112 л, 796 шт
  const unit = ({ "166": "кг", "112": "л", "796": "шт" } as Record<string, string>)[it.unit] ?? it.unit.replace(/\.$/, "");
  let qty = /^(кг|kg)$/.test(unit) ? { value: 1000, unit: "g" as const } : /^(л|l)$/.test(unit) ? { value: 1000, unit: "ml" as const } : parseQty(it.name.toLowerCase(), "");
  // в названии нет веса, а товар штучный
  if (!qty && prod.unit === "pcs") qty = { value: 1, unit: "pcs" };
  if (!qty || qty.unit !== prod.unit) return undefined;
  const price = Math.round((it.price / qty.value) * prod.packSize);
  if (!(price > 0)) return undefined;
  return { key, price };
}

export async function readReceipt(raw: string): Promise<Receipt> {
  const u = checkReceiptUrl(raw);
  const q = u.searchParams;
  const date = parseT(q.get("t"));
  const total = num(q.get("s"));
  let r: Receipt;

  if (u.hostname === "consumer.oofd.kz") {
    const i = q.get("i"), f = q.get("f"), s = q.get("s"), t = q.get("t");
    if (!i || !f || !s || !t) throw new Error("В ссылке нет данных чека (i, f, s, t). Попробуйте отсканировать QR ещё раз.");
    const api = `https://consumer.oofd.kz/api/consumer-proxy/api/tickets/get-by-url?${new URLSearchParams({ i, f, s, t })}`;
    const res = await get(api, { accept: "application/json" });
    let json: unknown;
    try {
      json = JSON.parse(res.text);
    } catch {
      throw new Error("ОФД Казахтелеком вернул не данные чека. Возможно, чек ещё не дошёл до ОФД: попробуйте через час.");
    }
    const { items, keys } = itemsFromJson(json);
    r = { ofd: "oofd.kz", url: u.toString(), date, total, seller: sellerFromJson(json), items, debugKeys: keys };
    r.storeId = detectStore(`${r.seller ?? ""} ${JSON.stringify(json).slice(0, 4000)}`);
  } else if (u.hostname.endsWith("ofd1.kz")) {
    const frag = new URL(u.toString());
    frag.searchParams.set("fragment", "1");
    frag.searchParams.set("captcha_skip", "1");
    let res = await get(frag.toString(), { "x-requested-with": "XMLHttpRequest", accept: "text/html,*/*" });
    let items = itemsFromHtml(res.text);
    if (!items.length) {
      res = await get(u.toString(), { accept: "text/html" });
      items = itemsFromHtml(res.text);
    }
    const text = decode(res.text);
    r = { ofd: "ofd1.kz", url: u.toString(), date, total, items, seller: [...text.matchAll(/(ТОО|ИП|АО)\s+[«"]?[^«»"]{2,60}[»"]?/g)].map((m) => m[0]).find((x) => !/транстелеком|казахтелеком|ОФД/i.test(x)) };
    r.storeId = detectStore(text.slice(0, 3000));
  } else {
    const res = await get(u.toString(), { accept: "text/html,application/json" });
    let items: ReceiptItem[] = [];
    let json: unknown;
    if (res.type.includes("json") || /^\s*[{[]/.test(res.text)) {
      try {
        json = JSON.parse(res.text);
        items = itemsFromJson(json).items;
      } catch {
        /* не JSON */
      }
    }
    if (!items.length) items = itemsFromHtml(res.text);
    const text = json ? JSON.stringify(json) : decode(res.text);
    r = { ofd: u.hostname, url: u.toString(), date, total, items, seller: json ? sellerFromJson(json) : undefined };
    r.storeId = detectStore(text.slice(0, 4000));
  }

  if (!r.items.length)
    throw new Error(`Не нашёл товаров в чеке на ${u.hostname}. Сайт мог показать проверку «я не робот»: откройте чек в браузере телефона, тогда я смогу попробовать ещё раз.`);
  for (const it of r.items) {
    const m = toPackPrice(it);
    if (m) {
      it.productKey = m.key;
      it.packPrice = m.price;
    }
  }
  return r;
}

/** Цены из чека для справочника: по одной на товар, самая свежая */
export function receiptToPrices(r: Receipt, storeId: string): StorePrice[] {
  const at = r.date ?? new Date().toISOString();
  const best = new Map<string, StorePrice>();
  for (const it of r.items) {
    if (!it.productKey || !it.packPrice) continue;
    const cur = best.get(it.productKey);
    if (!cur || it.packPrice < cur.price) best.set(it.productKey, { storeId, productKey: it.productKey, price: it.packPrice, source: "receipt", updatedAt: at, sourceName: it.name });
  }
  return [...best.values()];
}
