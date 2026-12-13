import { STORES } from "@/lib/stores";
import { ADAPTERS } from "@/lib/adapters";
import { hasDb } from "@/lib/db";
import { hasGroq } from "@/lib/groq";
import { CATALOG_META } from "@/lib/catalog";

export async function GET() {
  return Response.json({
    stores: STORES.map((s) => {
      const a = ADAPTERS.find((x) => x.storeId === s.id);
      return { ...s, adapter: a ? (a.enabled() ? "on" : "off") : "none" };
    }),
    catalog: CATALOG_META,
    db: hasDb(),
    ai: hasGroq(),
  });
}
