import { db, fail, ok } from "@/lib/db";
import { clean } from "@/lib/clean";
import { normalizeItems } from "@/lib/prizeCodes";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const body = (await req.json()) as { name?: string; quantity?: number; sort_order?: number; items?: unknown };
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) {
      update.name = clean(body.name);
      if (!update.name) return fail({ message: "กรุณากรอกชื่อของรางวัล" }, 400);
    }
    if (body.quantity !== undefined) update.quantity = Math.max(1, Math.floor(Number(body.quantity) || 1));
    if (body.items !== undefined) {
      const items = normalizeItems(body.items);
      update.items = items;
      if (items.length) update.quantity = items.length; // แยกรายชิ้น = จำนวนเท่ากับจำนวนชิ้น
    }
    if (body.sort_order !== undefined) update.sort_order = Math.floor(Number(body.sort_order) || 0);
    const { error } = await db().from("prizes").update(update).eq("id", id);
    if (error) throw error;
    return ok({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

/** ลบของรางวัล: ประวัติผู้โชคดียังอยู่ (เก็บชื่อของรางวัลไว้แล้ว) */
export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { error } = await db().from("prizes").delete().eq("id", id);
    if (error) throw error;
    return ok({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
