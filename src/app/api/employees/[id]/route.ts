import { db, EMPLOYEE_COLS, fail, ok } from "@/lib/db";
import { normalizeEmployee } from "@/lib/clean";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const input = normalizeEmployee(await req.json());
    if (!input.name) return fail({ message: "กรุณากรอกชื่อพนักงาน" }, 400);
    const { data, error } = await db().from("employees").update(input).eq("id", id).select(EMPLOYEE_COLS).single();
    if (error) throw error;
    return ok(data);
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { error } = await db().from("employees").delete().eq("id", id);
    if (error) throw error;
    return ok({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
