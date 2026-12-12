import { randomInt } from "node:crypto";
import { db, EMPLOYEE_COLS, fail, fetchAll, ok } from "@/lib/db";
import type { Employee } from "@/lib/types";

/** สุ่มผู้โชคดี 1 คนจากทั้งหมดอย่างเท่าเทียม (ฝั่ง server ด้วย crypto.randomInt) แล้วบันทึกผล */
export async function POST(req: Request) {
  try {
    const { prize, excludeWinners = true } = (await req.json().catch(() => ({}))) as {
      prize?: string;
      excludeWinners?: boolean;
    };
    let pool = await fetchAll<Employee>("employees", EMPLOYEE_COLS, [{ col: "id", asc: true }]);
    if (excludeWinners) {
      const won = await fetchAll<{ employee_id: string }>("winners", "employee_id", [{ col: "id", asc: true }]);
      const ids = new Set(won.map((w) => w.employee_id));
      pool = pool.filter((e) => !ids.has(e.id));
    }
    if (pool.length === 0) return fail({ message: "ไม่มีรายชื่อเหลือให้สุ่มแล้ว" }, 400);

    const employee = pool[randomInt(pool.length)];
    const { data, error } = await db()
      .from("winners")
      .insert({ employee_id: employee.id, prize: prize?.trim() || null })
      .select("id,prize,status,created_at")
      .single();
    if (error) throw error;
    return ok({ ...data, employee, remaining: pool.length - 1 });
  } catch (e) {
    return fail(e);
  }
}
