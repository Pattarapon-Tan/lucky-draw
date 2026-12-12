import { db, fail, ok } from "@/lib/db";
import { normalizeEmployee } from "@/lib/clean";
import type { EmployeeInput } from "@/lib/types";

const CHUNK = 500;

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { mode: "replace" | "upsert"; rows: unknown[] };
    if (!Array.isArray(body.rows)) return fail({ message: "ข้อมูลไม่ถูกต้อง" }, 400);

    // ทำความสะอาดข้อมูล และตัดรหัสซ้ำในไฟล์ (เก็บแถวสุดท้าย)
    const byCode = new Map<string, EmployeeInput>();
    const noCode: EmployeeInput[] = [];
    for (const raw of body.rows) {
      const r = normalizeEmployee(raw as Record<string, unknown>);
      if (!r.name && !r.code) continue;
      if (r.code) byCode.set(r.code, r);
      else noCode.push(r);
    }
    const withCode = [...byCode.values()];
    const client = db();

    if (body.mode === "replace") {
      const { error } = await client.from("employees").delete().not("id", "is", null);
      if (error) throw error;
    }
    for (let i = 0; i < withCode.length; i += CHUNK) {
      const { error } = await client
        .from("employees")
        .upsert(withCode.slice(i, i + CHUNK), { onConflict: "code" });
      if (error) throw error;
    }
    for (let i = 0; i < noCode.length; i += CHUNK) {
      const { error } = await client.from("employees").insert(noCode.slice(i, i + CHUNK));
      if (error) throw error;
    }
    return ok({ imported: withCode.length + noCode.length });
  } catch (e) {
    return fail(e);
  }
}
