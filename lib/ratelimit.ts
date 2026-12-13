const hits = new Map<string, number[]>();

/** Простое ограничение по IP в памяти функции: не защищает полностью, но гасит случайные повторы. */
export function rateLimit(req: Request, perMinute: number) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  list.push(now);
  hits.set(ip, list);
  return list.length <= perMinute;
}
