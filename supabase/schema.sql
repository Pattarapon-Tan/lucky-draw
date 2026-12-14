-- รันไฟล์นี้ใน Supabase > SQL Editor ครั้งเดียว
create table if not exists public.employees (
  id uuid primary key default gen_random_uuid(),
  no integer,
  dept text not null default '',
  code text unique,
  name text not null default '',
  name_en text,
  created_at timestamptz not null default now()
);

create table if not exists public.winners (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  prize text,
  status text not null default 'won' check (status in ('won', 'forfeited')),
  created_at timestamptz not null default now()
);

create index if not exists winners_employee_id_idx on public.winners(employee_id);

-- เปิด RLS โดยไม่มี policy: เข้าถึงได้เฉพาะฝั่ง server ที่ใช้ secret key เท่านั้น
alter table public.employees enable row level security;
alter table public.winners enable row level security;

-- งาน / ของรางวัล / หมายเหตุ (เหมือนไฟล์ migrations/002_events_prizes_notes.sql)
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

-- คลังเสียง (เหมือนไฟล์ migrations/003_sounds.sql)
create table if not exists public.sounds (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  path text not null,
  created_at timestamptz not null default now()
);
alter table public.sounds enable row level security;

-- ===== 004: รหัสของรางวัล =====
alter table public.prizes add column if not exists codes text[] not null default '{}';
alter table public.winners add column if not exists prize_code text;

-- ===== 005: ของรางวัลรายชิ้น (รหัส + ผู้สนับสนุน) =====
alter table public.prizes add column if not exists items jsonb not null default '[]';
alter table public.winners add column if not exists prize_item int;
alter table public.winners add column if not exists prize_sponsor text;
