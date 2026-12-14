import { connection } from "next/server";
import { db, fail, ok } from "@/lib/db";
import { clean } from "@/lib/clean";

export async function GET() {
  await connection();
  try {
    const { data, error } = await db()
      .from("events")
      .select("id,name,event_date,prizes(id,event_id,name,quantity,sort_order,codes)")
      .order("event_date", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .order("sort_order", { referencedTable: "prizes", ascending: true })
      .order("created_at", { referencedTable: "prizes", ascending: true });
    if (error) throw error;
    return ok(data);
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { name?: string; event_date?: string | null };
    const name = clean(body.name);
    if (!name) return fail({ message: "กรุณากรอกชื่องาน" }, 400);
    const { data, error } = await db()
      .from("events")
      .insert({ name, event_date: body.event_date || null })
      .select("id,name,event_date")
      .single();
    if (error) throw error;
    return ok({ ...data, prizes: [] }, 201);
  } catch (e) {
    return fail(e);
  }
}
