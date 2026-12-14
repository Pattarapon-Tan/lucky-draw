import { db, fail, ok } from "@/lib/db";
import { clean } from "@/lib/clean";
import { normalizeItems, parseCodes } from "@/lib/prizeCodes";

/**
 * เพิ่มของรางวัล: ใส่ codes (เช่น "D001-6") และ/หรือ sponsor (ใช้กับทุกชิ้น) เพื่อสร้างรายชิ้นได้เลย
 * หรือส่ง items มาตรง ๆ ก็ได้
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      event_id?: string;
      name?: string;
      quantity?: number;
      codes?: string;
      sponsor?: string;
      items?: unknown;
    };
    const name = clean(body.name);
    if (!body.event_id) return fail({ message: "กรุณาเลือกงาน" }, 400);
    if (!name) return fail({ message: "กรุณากรอกชื่อของรางวัล" }, 400);
    let quantity = Math.max(1, Math.floor(Number(body.quantity) || 1));
    let items = normalizeItems(body.items);
    if (!items.length) {
      const codes = parseCodes(body.codes);
      const sponsor = clean(body.sponsor) ?? "";
      if (codes.length) items = codes.map((code) => ({ code, sponsor }));
      else if (sponsor) items = Array.from({ length: quantity }, () => ({ code: "", sponsor }));
    }
    if (items.length) quantity = items.length;
    const { count } = await db().from("prizes").select("id", { count: "exact", head: true }).eq("event_id", body.event_id);
    const { data, error } = await db()
      .from("prizes")
      .insert({ event_id: body.event_id, name, quantity, items, sort_order: count ?? 0 })
      .select("id,event_id,name,quantity,sort_order,items")
      .single();
    if (error) throw error;
    return ok(data, 201);
  } catch (e) {
    return fail(e);
  }
}
