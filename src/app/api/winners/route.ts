import { connection } from "next/server";
import { db, fail, fetchAll, ok, WINNER_COLS } from "@/lib/db";
import type { Winner } from "@/lib/types";

export async function GET() {
  await connection();
  try {
    const rows = await fetchAll<Winner>("winners", WINNER_COLS, [{ col: "created_at", asc: false }]);
    return ok(rows);
  } catch (e) {
    return fail(e);
  }
}

/** ล้างผลการสุ่ม (ทั้งหมด หรือเฉพาะงานที่ระบุด้วย ?event=<id>) */
export async function DELETE(req: Request) {
  try {
    const eventId = new URL(req.url).searchParams.get("event");
    let q = db().from("winners").delete();
    q = eventId ? q.eq("event_id", eventId) : q.not("id", "is", null);
    const { error } = await q;
    if (error) throw error;
    return ok({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
