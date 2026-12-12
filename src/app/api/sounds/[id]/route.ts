import { db, fail, ok } from "@/lib/db";
import { clean } from "@/lib/clean";
import { SOUND_BUCKET, soundUrl, uploadSound } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };

/** แก้ชื่อ และ/หรือ แทนที่ไฟล์ (multipart: name?, file?) */
export async function PUT(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { data: cur, error: getError } = await db().from("sounds").select("path").eq("id", id).single();
    if (getError) throw getError;
    const form = await req.formData();
    const update: Record<string, string> = {};
    const name = clean(form.get("name"));
    if (name) update.name = name;
    const file = form.get("file");
    if (file instanceof File && file.size > 0) update.path = await uploadSound(file);
    const { data, error } = await db().from("sounds").update(update).eq("id", id).select("id,name,path,created_at").single();
    if (error) throw error;
    if (update.path) await db().storage.from(SOUND_BUCKET).remove([cur.path]);
    return ok({ ...data, url: soundUrl(data.path) });
  } catch (e) {
    return fail(e, (e as { status?: number }).status);
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { data, error } = await db().from("sounds").delete().eq("id", id).select("path").single();
    if (error) throw error;
    await db().storage.from(SOUND_BUCKET).remove([data.path]);
    return ok({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
