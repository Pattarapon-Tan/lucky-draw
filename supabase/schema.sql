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
