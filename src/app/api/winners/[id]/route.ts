import { db, fail, ok } from "@/lib/db";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { status } = (await req.json()) as { status: string };
    if (status !== "won" && status !== "forfeited") return fail({ message: "สถานะไม่ถูกต้อง" }, 400);
    const { error } = await db().from("winners").update({ status }).eq("id", id);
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
