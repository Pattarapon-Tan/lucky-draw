import { db, fail, ok } from "@/lib/db";
import { clean } from "@/lib/clean";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { event_id?: string; name?: string; quantity?: number };
    const name = clean(body.name);
    const quantity = Math.max(1, Math.floor(Number(body.quantity) || 1));
    if (!body.event_id) return fail({ message: "กรุณาเลือกงาน" }, 400);
    if (!name) return fail({ message: "กรุณากรอกชื่อของรางวัล" }, 400);
    const { count } = await db().from("prizes").select("id", { count: "exact", head: true }).eq("event_id", body.event_id);
    const { data, error } = await db()
      .from("prizes")
      .insert({ event_id: body.event_id, name, quantity, sort_order: count ?? 0 })
      .select("id,event_id,name,quantity,sort_order")
      .single();
    if (error) throw error;
    return ok(data, 201);
  } catch (e) {
    return fail(e);
  }
}
