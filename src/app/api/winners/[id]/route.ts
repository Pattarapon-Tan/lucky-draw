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
