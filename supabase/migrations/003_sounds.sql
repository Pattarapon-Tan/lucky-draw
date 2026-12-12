-- คลังเสียง: รันไฟล์นี้ใน Supabase > SQL Editor (รันซ้ำได้)
-- ไฟล์เสียงเก็บใน Storage bucket "sounds" (แอปสร้าง bucket ให้อัตโนมัติตอนอัปโหลดครั้งแรก)
create table if not exists public.sounds (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  path text not null,
  created_at timestamptz not null default now()
);
alter table public.sounds enable row level security;
