-- ของรางวัลรายชิ้น: แต่ละชิ้นมีรหัสและผู้สนับสนุนของตัวเอง (แทนคอลัมน์ codes เดิม)
alter table public.prizes add column if not exists items jsonb not null default '[]';
alter table public.winners add column if not exists prize_item int;          -- ชิ้นที่ได้ (เริ่มที่ 1)
alter table public.winners add column if not exists prize_sponsor text;      -- ผู้สนับสนุนของชิ้นนั้น
alter table public.winners add column if not exists prize_code text;

-- ย้ายรหัสเดิม (ถ้ามี) มาเป็นรายชิ้น
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'prizes' and column_name = 'codes') then
    update public.prizes
      set items = (select jsonb_agg(jsonb_build_object('code', c, 'sponsor', '') order by o) from unnest(codes) with ordinality as t(c, o))
      where items = '[]'::jsonb and cardinality(codes) > 0;
    update public.winners w
      set prize_item = array_position(p.codes, w.prize_code)
      from public.prizes p
      where w.prize_id = p.id and w.prize_code is not null and w.prize_item is null;
  end if;
end $$;
