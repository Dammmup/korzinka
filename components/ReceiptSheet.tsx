"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { PRODUCT_MAP, shortLabel } from "@/lib/catalog";
import { STORES, storeById } from "@/lib/stores";
import { loadReceipts, saveReceipts, tenge, type SavedReceipt } from "@/lib/client";
import type { StorePrice } from "@/lib/types";

interface ReceiptItem {
  name: string;
  price: number;
  qty: number;
  unit: string;
  sum: number;
  productKey?: string;
  packPrice?: number;
}
interface Receipt {
  ofd: string;
  url: string;
  date?: string;
  seller?: string;
  storeId?: string;
  total?: number;
  items: ReceiptItem[];
}

type Mode = "menu" | "camera" | "link" | "loading" | "result" | "error";

const fmtDate = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "short" }) : "");

/** QR из картинки: сначала встроенный BarcodeDetector (Android Chrome), потом jsQR (iPhone и остальные). */
async function decodeQr(source: CanvasImageSource & { width?: number }, canvas: HTMLCanvasElement): Promise<string | null> {
  const BD = (window as unknown as { BarcodeDetector?: new (o: object) => { detect: (s: CanvasImageSource) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
  if (BD) {
    try {
      const codes = await new BD({ formats: ["qr_code"] }).detect(source);
      if (codes[0]?.rawValue) return codes[0].rawValue;
    } catch {
      /* перейдём к jsQR */
    }
  }
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  const w = canvas.width,
    h = canvas.height;
  ctx.drawImage(source, 0, 0, w, h);
  const { default: jsQR } = await import("jsqr");
  const data = ctx.getImageData(0, 0, w, h);
  return jsQR(data.data, w, h, { inversionAttempts: "attemptBoth" })?.data ?? null;
}

export default function ReceiptSheet({ open, onClose, onSaved, defaultStore }: { open: boolean; onClose: () => void; onSaved?: () => void; defaultStore?: string }) {
  const [mode, setMode] = useState<Mode>("menu");
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [prices, setPrices] = useState<StorePrice[]>([]);
  const [store, setStore] = useState<string>("");
  const [saved, setSaved] = useState<SavedReceipt[]>([]);
  const [done, setDone] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const scanning = useRef(false);

  useEffect(() => {
    if (open) {
      setSaved(loadReceipts());
      setMode("menu");
      setDone("");
      setError("");
    }
  }, [open]);

  const stopCamera = useCallback(() => {
    scanning.current = false;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }, []);
  useEffect(() => () => stopCamera(), [stopCamera]);
  useEffect(() => {
    if (!open) stopCamera();
  }, [open, stopCamera]);

  const read = useCallback(
    async (url: string) => {
      stopCamera();
      setMode("loading");
      setError("");
      try {
        const res = await fetch("/api/receipt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }) });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || `Ошибка ${res.status}`);
        setReceipt(d.receipt);
        setPrices(d.prices ?? []);
        setStore(d.receipt.storeId ?? defaultStore ?? "");
        setMode("result");
      } catch (e) {
        setError((e as Error).message);
        setMode("error");
      }
    },
    [stopCamera, defaultStore]
  );

  const startCamera = async () => {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Камера недоступна в этом браузере. Сфотографируйте чек или вставьте ссылку.");
      setMode("error");
      return;
    }
    try {
      setMode("camera");
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false });
      stream.current = s;
      if (!video.current) await new Promise((r) => requestAnimationFrame(() => r(null)));
      const v = video.current;
      if (!v) throw new Error("no video");
      v.srcObject = s;
      await v.play();
      scanning.current = true;
      const tick = async () => {
        if (!scanning.current || !video.current || !canvas.current) return;
        const vv = video.current;
        if (vv.videoWidth) {
          const scale = Math.min(1, 720 / vv.videoWidth);
          canvas.current.width = Math.round(vv.videoWidth * scale);
          canvas.current.height = Math.round(vv.videoHeight * scale);
          const text = await decodeQr(vv, canvas.current);
          if (text && scanning.current) return read(text);
        }
        setTimeout(tick, 280);
      };
      tick();
    } catch {
      stopCamera();
      setError("Нет доступа к камере. Разрешите камеру для этого сайта или сфотографируйте чек.");
      setMode("error");
    }
  };

  const fromPhoto = async (file: File) => {
    setMode("loading");
    try {
      const bmp = await createImageBitmap(file);
      const c = canvas.current!;
      // пробуем в двух размерах: мелкий QR на большой фотографии читается лучше крупнее
      for (const max of [1400, 2200, 900]) {
        const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
        c.width = Math.round(bmp.width * scale);
        c.height = Math.round(bmp.height * scale);
        const text = await decodeQr(bmp, c);
        if (text) return read(text);
      }
      throw new Error("Не нашёл QR-код на фото. Снимите чек ближе, чтобы QR был чётким и занимал треть кадра.");
    } catch (e) {
      setError((e as Error).message);
      setMode("error");
    }
  };

  const saveIt = async () => {
    if (!receipt || !store) return;
    const list = prices.map((p) => ({ ...p, storeId: store }));
    const rec: SavedReceipt = {
      id: receipt.url,
      storeId: store,
      date: receipt.date ?? new Date().toISOString(),
      seller: receipt.seller,
      total: receipt.total,
      ofd: receipt.ofd,
      itemCount: receipt.items.length,
      prices: list,
    };
    const next = [rec, ...loadReceipts().filter((r) => r.id !== rec.id)];
    saveReceipts(next);
    setSaved(next);
    // если подключена база, цены сохранятся и там
    fetch("/api/receipt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ save: true, storeId: store, prices: list }) }).catch(() => {});
    setDone(`Сохранил ${list.length} ${pl(list.length, "цену", "цены", "цен")} ${storeById(store)?.name ?? ""}.`);
    setMode("menu");
    onSaved?.();
  };

  const remove = (id: string) => {
    const next = loadReceipts().filter((r) => r.id !== id);
    saveReceipts(next);
    setSaved(next);
    onSaved?.();
  };

  const matched = receipt?.items.filter((i) => i.productKey) ?? [];
  const other = receipt?.items.filter((i) => !i.productKey) ?? [];

  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  // лист рисуется в body: у родителей есть анимации с transform, внутри них position: fixed не работает
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="sheet-back" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => (stopCamera(), onClose())}>
          <motion.div
            className="sheet"
            role="dialog"
            aria-label="Цены из чека"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 300, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sheet-head">
              <b>🧾 Цены из чека</b>
              <button className="sheet-x" onClick={() => (stopCamera(), onClose())} aria-label="Закрыть">
                ✕
              </button>
            </div>
            <canvas ref={canvas} style={{ display: "none" }} />

            {mode === "menu" && (
              <>
                {done && <div className="note ok">✅ {done} Они войдут в расчёт корзины.</div>}
                <p className="sheet-p">Отсканируйте QR-код с чека Magnum, Small, Anvar или другого магазина. Я возьму из него настоящие цены продуктов.</p>
                <button className="btn" onClick={startCamera}>
                  📷 Сканировать QR
                </button>
                <label className="btn ghost" style={{ display: "block", textAlign: "center", marginTop: 10 }}>
                  🖼️ Выбрать фото чека
                  <input type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && fromPhoto(e.target.files[0])} />
                </label>
                <button className="btn ghost" style={{ marginTop: 10 }} onClick={() => setMode("link")}>
                  🔗 Вставить ссылку из QR
                </button>
                {saved.length > 0 && (
                  <div className="receipts">
                    <small>Сохранённые чеки</small>
                    {saved.map((r) => (
                      <div key={r.id} className="receipt-row">
                        <span>
                          {storeById(r.storeId)?.emoji} <b>{storeById(r.storeId)?.name}</b> · {fmtDate(r.date)}
                          <small>
                            {r.prices.length} {pl(r.prices.length, "цена", "цены", "цен")} из {r.itemCount} {pl(r.itemCount, "строки", "строк", "строк")}{r.total ? ` · чек на ${tenge(r.total)}` : ""}
                          </small>
                        </span>
                        <button className="sheet-x" onClick={() => remove(r.id)} aria-label="Удалить чек">
                          🗑️
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {mode === "camera" && (
              <div className="cam">
                <video ref={video} playsInline muted />
                <div className="cam-frame" />
                <p className="sheet-p">Наведите камеру на QR-код чека</p>
                <button className="btn ghost" onClick={() => (stopCamera(), setMode("menu"))}>
                  Отмена
                </button>
              </div>
            )}

            {mode === "link" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (link.trim()) read(link.trim());
                }}
              >
                <p className="sheet-p">Ссылка из QR-кода выглядит так: consumer.oofd.kz/?i=…&f=…&s=…&t=…</p>
                <input className="input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://consumer.oofd.kz/?i=…" inputMode="url" />
                <button className="btn" style={{ marginTop: 10 }} disabled={!link.trim()}>
                  Прочитать чек
                </button>
                <button type="button" className="btn ghost" style={{ marginTop: 10 }} onClick={() => setMode("menu")}>
                  Назад
                </button>
              </form>
            )}

            {mode === "loading" && (
              <div className="sheet-wait">
                <motion.div className="big" animate={{ rotate: [0, -8, 8, 0] }} transition={{ repeat: Infinity, duration: 1.2 }}>
                  🧾
                </motion.div>
                <p className="sheet-p">Читаю чек…</p>
              </div>
            )}

            {mode === "error" && (
              <>
                <div className="note warn">{error}</div>
                <button className="btn ghost" style={{ marginTop: 12 }} onClick={() => setMode("menu")}>
                  Попробовать ещё раз
                </button>
              </>
            )}

            {mode === "result" && receipt && (
              <>
                <p className="sheet-p">
                  Чек от {fmtDate(receipt.date)}
                  {receipt.total ? ` на ${tenge(receipt.total)}` : ""}, {receipt.items.length} {pl(receipt.items.length, "строка", "строки", "строк")}. {receipt.seller ? `Продавец: ${receipt.seller}.` : ""}
                </p>
                {receipt.date && Date.now() - Date.parse(receipt.date) > 90 * 86400000 && (
                  <div className="note warn" style={{ marginBottom: 10 }}>
                    Чек старше трёх месяцев: цены из него уже не попадут в расчёт.
                  </div>
                )}
                <small className="sheet-label">Из какого магазина чек?</small>
                <div className="chips" style={{ marginBottom: 12 }}>
                  {STORES.map((s) => (
                    <button key={s.id} className={`chip ${store === s.id ? "on" : ""}`} onClick={() => setStore(s.id)}>
                      {s.emoji} {s.name}
                    </button>
                  ))}
                </div>
                {matched.length > 0 ? (
                  <div className="receipts">
                    <small>Узнал {matched.length} {pl(matched.length, "продукт", "продукта", "продуктов")} для рецептов:</small>
                    {matched.map((it, i) => {
                      const prod = PRODUCT_MAP.get(it.productKey!);
                      return (
                        <div key={i} className="receipt-row">
                          <span>
                            {it.name}
                            <small>
                              {tenge(it.price)} × {it.qty}{it.unit ? ` ${it.unit}` : ""} → {shortLabel(prod?.name ?? "")} {tenge(it.packPrice!)}
                            </small>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="note warn">В этом чеке нет продуктов, которые я использую в рецептах.</div>
                )}
                {other.length > 0 && <p className="sheet-p muted">Ещё {other.length} {pl(other.length, "строка", "строки", "строк")} не про продукты из рецептов или я их не узнал.</p>}
                <button className="btn" style={{ marginTop: 12 }} disabled={!store || !prices.length} onClick={saveIt}>
                  {store ? `Сохранить ${prices.length} ${pl(prices.length, "цену", "цены", "цен")}` : "Выберите магазин"}
                </button>
                <button className="btn ghost" style={{ marginTop: 10 }} onClick={() => setMode("menu")}>
                  Отмена
                </button>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

function pl(n: number, one: string, few: string, many: string) {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}
