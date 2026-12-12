import { connection } from "next/server";
import { db, EMPLOYEE_COLS, fail, fetchAll, ok } from "@/lib/db";
import { normalizeEmployee } from "@/lib/clean";
import type { Employee } from "@/lib/types";

export async function GET() {
  await connection();
  try {
    const rows = await fetchAll<Employee>("employees", EMPLOYEE_COLS, [
      { col: "no", asc: true },
      { col: "created_at", asc: true },
    ]);
    return ok(rows);
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  try {
    const input = normalizeEmployee(await req.json());
    if (!input.name) return fail({ message: "กรุณากรอกชื่อพนักงาน" }, 400);
    const { data, error } = await db().from("employees").insert(input).select(EMPLOYEE_COLS).single();
    if (error) throw error;
    return ok(data, 201);
  } catch (e) {
    return fail(e);
  }
}

/** ลบพนักงานทั้งหมด (ผลการสุ่มจะถูกลบตามด้วย) */
export async function DELETE() {
  try {
    const { error } = await db().from("employees").delete().not("id", "is", null);
    if (error) throw error;
    return ok({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
