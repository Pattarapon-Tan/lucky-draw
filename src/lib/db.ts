import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

let client: SupabaseClient | null = null;

export function db() {
  if (client) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("ยังไม่ได้ตั้งค่า SUPABASE_URL และ SUPABASE_SECRET_KEY");
  client = createClient(url, key, { auth: { persistSession: false } });
  return client;
}

export const EMPLOYEE_COLS = "id,no,dept,code,name,name_en";
export const WINNER_COLS = `id,prize,prize_id,prize_item,prize_code,prize_sponsor,event_id,note,status,created_at,employee:employees(${EMPLOYEE_COLS}),event:events(name,event_date)`;

/** ดึงข้อมูลทั้งหมดแบบแบ่งหน้า (Supabase จำกัด 1000 แถวต่อครั้ง) */
export async function fetchAll<T>(table: string, select: string, order: { col: string; asc: boolean }[]) {
  const out: T[] = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    let q = db().from(table).select(select);
    for (const o of order) q = q.order(o.col, { ascending: o.asc, nullsFirst: false });
    const { data, error } = await q.range(from, from + size - 1);
    if (error) throw error;
    out.push(...(data as T[]));
    if (!data || data.length < size) return out;
  }
}

export function ok(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

export function fail(err: unknown, status: number = 500) {
  const e = err as { message?: string; code?: string };
  let message = e?.message ?? "เกิดข้อผิดพลาด";
  if (e?.code === "42P01" || e?.code === "PGRST205" || e?.code === "42703" || e?.code === "PGRST200" || e?.code === "PGRST204") {
    message = "ฐานข้อมูลยังไม่อัปเดต: กรุณารันไฟล์ใน supabase/migrations/ (002 ถึง 005) ใน Supabase SQL Editor";
  } else if (e?.code === "23505") {
    message = "รหัสพนักงานนี้มีอยู่แล้ว";
    status = 409;
  }
  return NextResponse.json({ error: message }, { status });
}
