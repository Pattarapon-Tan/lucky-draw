import { db } from "./db";

export const SOUND_BUCKET = "sounds";
export const MAX_SOUND_BYTES = 4 * 1024 * 1024; // Vercel รับ request ได้ไม่เกิน ~4.5MB

let bucketReady = false;

/** สร้าง bucket สาธารณะสำหรับไฟล์เสียง ถ้ายังไม่มี */
export async function ensureSoundBucket() {
  if (bucketReady) return;
  const storage = db().storage;
  const { error } = await storage.getBucket(SOUND_BUCKET);
  if (error) {
    const { error: createError } = await storage.createBucket(SOUND_BUCKET, { public: true });
    if (createError && !/already exists/i.test(createError.message)) throw createError;
  }
  bucketReady = true;
}

export const soundUrl = (path: string) => db().storage.from(SOUND_BUCKET).getPublicUrl(path).data.publicUrl;

/** อัปโหลดไฟล์เสียงและคืน path */
export async function uploadSound(file: File) {
  if (!file.type.startsWith("audio/")) throw Object.assign(new Error("ไฟล์ต้องเป็นไฟล์เสียง (mp3, wav, ogg, m4a)"), { status: 400 });
  if (file.size > MAX_SOUND_BYTES) throw Object.assign(new Error("ไฟล์ใหญ่เกิน 4MB"), { status: 400 });
  await ensureSoundBucket();
  const ext = (file.name.split(".").pop() || "mp3").toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `${crypto.randomUUID()}.${ext}`;
  const { error } = await db().storage.from(SOUND_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return path;
}
