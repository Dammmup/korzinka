import { randomUUID } from "node:crypto";
import { tryDb } from "@/lib/db";
import { normalizeProfile, normalizeRecipes, normalizeSlots } from "@/lib/validate";
import type { Plan } from "@/lib/types";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Partial<Plan>;
  const plan: Plan = {
    id: randomUUID().slice(0, 12),
    createdAt: new Date().toISOString(),
    profile: normalizeProfile(body.profile),
    recipes: normalizeRecipes(body.recipes),
    slots: normalizeSlots(body.slots),
    basket: body.basket as Plan["basket"],
    budget: body.budget as Plan["budget"],
    aiUsed: Boolean(body.aiUsed),
    pricesNote: typeof body.pricesNote === "string" ? body.pricesNote.slice(0, 300) : "",
  };
  const db = await tryDb();
  if (!db) return Response.json({ id: plan.id, saved: false, plan });
  await db.collection("plans").insertOne({ ...plan, _id: plan.id as never });
  return Response.json({ id: plan.id, saved: true, plan });
}
