import { connection } from "next/server";
import { db, fail, ok } from "@/lib/db";
import { clean } from "@/lib/clean";
import { soundUrl, uploadSound } from "@/lib/storage";

export async function GET() {
  await connection();
  try {
    const { data, error } = await db().from("sounds").select("id,name,path,created_at").order("created_at");
    if (error) throw error;
    return ok(data.map((s) => ({ ...s, url: soundUrl(s.path) })));
  } catch (e) {
    return fail(e);
  }
}

/** อัปโหลดเสียงใหม่ (multipart: name, file) */
export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return fail({ message: "กรุณาเลือกไฟล์เสียง" }, 400);
    const name = clean(form.get("name")) || file.name.replace(/\.[^.]+$/, "");
    const path = await uploadSound(file);
    const { data, error } = await db().from("sounds").insert({ name, path }).select("id,name,path,created_at").single();
    if (error) {
      await db().storage.from("sounds").remove([path]);
      throw error;
    }
    return ok({ ...data, url: soundUrl(data.path) }, 201);
  } catch (e) {
    return fail(e, (e as { status?: number }).status);
  }
}
