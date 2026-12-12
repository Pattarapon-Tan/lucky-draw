import { randomInt } from "node:crypto";
import { db, EMPLOYEE_COLS, fail, fetchAll, ok } from "@/lib/db";
import type { Employee } from "@/lib/types";

/**
 * สุ่มผู้โชคดี 1 คนจากทั้งหมดอย่างเท่าเทียม (ฝั่ง server ด้วย crypto.randomInt) แล้วบันทึกผล
 * excludeWinners: ไม่สุ่มคนที่ได้รางวัลแล้ว "ในงานเดียวกัน" (ถ้าไม่เลือกงาน = ทุกงาน)
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      eventId?: string | null;
      prizeId?: string | null;
      prize?: string;
      excludeWinners?: boolean;
    };
    const client = db();
    const eventId = body.eventId || null;
    let prizeName = body.prize?.trim() || null;

    if (body.prizeId) {
      const { data: p, error } = await client
        .from("prizes")
        .select("id,name,quantity,event_id")
        .eq("id", body.prizeId)
        .single();
      if (error) throw error;
      const { count } = await client
        .from("winners")
        .select("id", { count: "exact", head: true })
        .eq("prize_id", p.id)
        .eq("status", "won");
      if ((count ?? 0) >= p.quantity) return fail({ message: `ของรางวัล "${p.name}" ครบจำนวนแล้ว` }, 400);
      prizeName = p.name;
    }

    let pool = await fetchAll<Employee>("employees", EMPLOYEE_COLS, [{ col: "id", asc: true }]);
    if (body.excludeWinners ?? true) {
      let q = client.from("winners").select("employee_id");
      if (eventId) q = q.eq("event_id", eventId);
      const ids = new Set<string>();
      for (let from = 0; ; from += 1000) {
        const { data, error } = await q.order("id").range(from, from + 999);
        if (error) throw error;
        data.forEach((w) => ids.add(w.employee_id));
        if (data.length < 1000) break;
      }
      pool = pool.filter((e) => !ids.has(e.id));
    }
    if (pool.length === 0) return fail({ message: "ไม่มีรายชื่อเหลือให้สุ่มแล้ว" }, 400);

    const employee = pool[randomInt(pool.length)];
    const { data, error } = await client
      .from("winners")
      .insert({ employee_id: employee.id, prize: prizeName, prize_id: body.prizeId || null, event_id: eventId })
      .select("id,prize,prize_id,event_id,note,status,created_at")
      .single();
    if (error) throw error;
    return ok({ ...data, employee, remaining: pool.length - 1 });
  } catch (e) {
    return fail(e);
  }
}
