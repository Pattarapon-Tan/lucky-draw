-- รหัสของรางวัลแต่ละชิ้น (เช่น D001-D006) และรหัสที่ผู้โชคดีได้รับ
alter table public.prizes add column if not exists codes text[] not null default '{}';
alter table public.winners add column if not exists prize_code text;
