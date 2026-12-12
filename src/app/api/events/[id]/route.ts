import { db, fail, ok } from "@/lib/db";
import { clean } from "@/lib/clean";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const body = (await req.json()) as { name?: string; event_date?: string | null };
    const name = clean(body.name);
    if (!name) return fail({ message: "กรุณากรอกชื่องาน" }, 400);
    const { error } = await db().from("events").update({ name, event_date: body.event_date || null }).eq("id", id);
    if (error) throw error;
    return ok({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

/** ลบงาน: ของรางวัลของงานถูกลบด้วย ส่วนประวัติผู้โชคดียังอยู่ */
export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { error } = await db().from("events").delete().eq("id", id);
    if (error) throw error;
    return ok({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
