import { connection } from "next/server";
import { db, EMPLOYEE_COLS, fail, fetchAll, ok } from "@/lib/db";
import type { Winner } from "@/lib/types";

export async function GET() {
  await connection();
  try {
    const rows = await fetchAll<Winner>(
      "winners",
      `id,prize,status,created_at,employee:employees(${EMPLOYEE_COLS})`,
      [{ col: "created_at", asc: false }],
    );
    return ok(rows);
  } catch (e) {
    return fail(e);
  }
}

/** ล้างผลการสุ่มทั้งหมด */
export async function DELETE() {
  try {
    const { error } = await db().from("winners").delete().not("id", "is", null);
    if (error) throw error;
    return ok({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
