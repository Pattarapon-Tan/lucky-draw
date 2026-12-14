import { db, fail, ok } from "@/lib/db";

type Ctx = { params: Promise<{ id: string }> };

/** แก้สถานะ (won/forfeited) และ/หรือ หมายเหตุ */
export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const body = (await req.json()) as { status?: string; note?: string | null };
    const update: Record<string, unknown> = {};
    if (body.status !== undefined) {
      if (body.status !== "won" && body.status !== "forfeited") return fail({ message: "สถานะไม่ถูกต้อง" }, 400);
      update.status = body.status;
      if (body.status === "won") {
        // กลับมาเป็น "ได้รับรางวัล": ชิ้นนั้นต้องยังไม่ถูกมอบให้คนอื่น
        const { data: w, error: e1 } = await db().from("winners").select("prize_id,prize_item,prize_code").eq("id", id).single();
        if (e1) throw e1;
        if (w.prize_id && w.prize_item) {
          const { count, error: e2 } = await db()
            .from("winners")
            .select("id", { count: "exact", head: true })
            .eq("prize_id", w.prize_id)
            .eq("prize_item", w.prize_item)
            .eq("status", "won")
            .neq("id", id);
          if (e2) throw e2;
          if (count) return fail({ message: `ของรางวัลชิ้นที่ ${w.prize_item}${w.prize_code ? ` (${w.prize_code})` : ""} ถูกมอบให้คนอื่นไปแล้ว` }, 409);
        }
      }
    }
    if (body.note !== undefined) update.note = body.note?.trim() || null;
    const { error } = await db().from("winners").update(update).eq("id", id);
    if (error) throw error;
    return ok({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

/** ลบผลการสุ่ม: พนักงานคนนี้จะกลับไปมีสิทธิ์ถูกสุ่มอีกครั้ง */
export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { error } = await db().from("winners").delete().eq("id", id);
    if (error) throw error;
    return ok({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
