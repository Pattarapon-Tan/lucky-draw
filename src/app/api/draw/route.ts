import { randomInt } from "node:crypto";
import { db, EMPLOYEE_COLS, fail, fetchAll, ok } from "@/lib/db";
import type { Employee, PrizeItem } from "@/lib/types";

/**
 * สุ่มผู้โชคดี count คน (1-10, ไม่ซ้ำกัน) จากทั้งหมดอย่างเท่าเทียม (ฝั่ง server ด้วย crypto.randomInt) แล้วบันทึกผล
 * ผลลัพธ์: ข้อมูลคนแรก (รูปแบบเดิม) + winners = ทุกคนตามลำดับ
 * excludeWinners: ไม่สุ่มคนที่ได้รางวัลแล้ว "ในงานเดียวกัน" (ถ้าไม่เลือกงาน = ทุกงาน)
 */
const MAX_COUNT = 10;

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      eventId?: string | null;
      prizeId?: string | null;
      prize?: string;
      excludeWinners?: boolean;
      count?: number;
    };
    const n = Math.floor(Number(body.count ?? 1));
    if (!(n >= 1 && n <= MAX_COUNT)) return fail({ message: `สุ่มได้ครั้งละ 1-${MAX_COUNT} คน` }, 400);
    const client = db();
    const eventId = body.eventId || null;
    let prizeName = body.prize?.trim() || null;
    let freeItems: (PrizeItem & { no: number })[] = [];

    if (body.prizeId) {
      const { data: p, error } = await client
        .from("prizes")
        .select("id,name,quantity,event_id,items")
        .eq("id", body.prizeId)
        .single();
      if (error) throw error;
      const { count } = await client
        .from("winners")
        .select("id", { count: "exact", head: true })
        .eq("prize_id", p.id)
        .eq("status", "won");
      const left = p.quantity - (count ?? 0);
      if (left <= 0) return fail({ message: `ของรางวัล "${p.name}" ครบจำนวนแล้ว` }, 400);
      if (n > left) return fail({ message: `ของรางวัล "${p.name}" เหลือแค่ ${left} รางวัล` }, 400);
      prizeName = p.name;
      // ชิ้นที่ยังไม่ถูกมอบให้ใคร (คนที่สละสิทธิ์ = คืนชิ้นนั้น) เรียงตามลำดับ
      const items = (p.items ?? []) as PrizeItem[];
      if (items.length) {
        const { data: used, error: e2 } = await client
          .from("winners")
          .select("prize_item")
          .eq("prize_id", p.id)
          .eq("status", "won")
          .not("prize_item", "is", null);
        if (e2) throw e2;
        const taken = new Set(used.map((u) => u.prize_item));
        freeItems = items.map((it, i) => ({ ...it, no: i + 1 })).filter((it) => !taken.has(it.no));
      }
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
    if (pool.length < n) return fail({ message: `เหลือรายชื่อให้สุ่มแค่ ${pool.length} คน` }, 400);

    // Fisher-Yates บางส่วน: ได้ n คนแรกแบบสุ่มไม่ซ้ำ
    const picked = [...pool];
    for (let i = 0; i < n; i++) {
      const j = i + randomInt(picked.length - i);
      [picked[i], picked[j]] = [picked[j], picked[i]];
    }
    picked.length = n;

    const { data, error } = await client
      .from("winners")
      .insert(
        picked.map((e, i) => ({ employee_id: e.id, prize: prizeName, prize_id: body.prizeId || null, prize_item: freeItems[i]?.no ?? null,
          prize_code: freeItems[i]?.code || null,
          prize_sponsor: freeItems[i]?.sponsor || null,
          event_id: eventId,
        })),
      )
      .select("id,employee_id,prize,prize_id,prize_item,prize_code,prize_sponsor,event_id,note,status,created_at");
    if (error) throw error;
    const winners = picked.map((employee) => {
      const row = data.find((d) => d.employee_id === employee.id)!;
      return { id: row.id, prize: row.prize, prize_id: row.prize_id, prize_item: row.prize_item, prize_code: row.prize_code, prize_sponsor: row.prize_sponsor, event_id: row.event_id, note: row.note, status: row.status, created_at: row.created_at, employee, remaining: pool.length - n };
    });
    return ok({ ...winners[0], winners });
  } catch (e) {
    return fail(e);
  }
}
