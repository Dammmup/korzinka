import { loadLive, LIVE_STORES, liveEnabled } from "@/lib/live";
import { hasDb } from "@/lib/db";

/** Откуда сейчас берутся цены: живые с сайтов магазинов, база, справочник. */
export async function GET() {
  const live = await loadLive(LIVE_STORES);
  return Response.json({ liveEnabled: liveEnabled(), live: live.status, db: hasDb() });
}
