import { tryDb } from "@/lib/db";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[a-f0-9-]{6,40}$/i.test(id)) return Response.json({ error: "not found" }, { status: 404 });
  const db = await tryDb();
  if (!db) return Response.json({ error: "no db" }, { status: 404 });
  const plan = await db.collection("plans").findOne({ _id: id as never });
  if (!plan) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ plan });
}
