-- อัปเดตจากเวอร์ชันแรก: รันไฟล์นี้ใน Supabase > SQL Editor (รันซ้ำได้ ไม่เสียข้อมูลเดิม)
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  event_date date,
  created_at timestamptz not null default now()
);

create table if not exists public.prizes (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  name text not null,
  quantity integer not null default 1 check (quantity > 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists prizes_event_id_idx on public.prizes(event_id);

alter table public.winners add column if not exists note text;
alter table public.winners add column if not exists event_id uuid references public.events(id) on delete set null;
alter table public.winners add column if not exists prize_id uuid references public.prizes(id) on delete set null;
create index if not exists winners_event_id_idx on public.winners(event_id);
create index if not exists winners_prize_id_idx on public.winners(prize_id);

alter table public.events enable row level security;
alter table public.prizes enable row level security;
