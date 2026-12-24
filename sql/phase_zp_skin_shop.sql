-- 造型商城、點數換討伐幣、全校共用的商品價格／上下架（只有指定帳號能改）
create table if not exists public.game_shop_settings (
  item text primary key,
  kind text not null check (kind in ('item', 'skin')),
  price integer not null check (price between 1 and 1000000),
  on_sale boolean not null default true
);
insert into public.game_shop_settings (item, kind, price) values
  ('look', 'item', 2000), ('job', 'item', 5000), ('converter', 'item', 200), ('xmas', 'skin', 500)
on conflict (item) do nothing;

create table if not exists public.game_skins (
  student_id text not null references public.students(id) on delete cascade,
  skin text not null check (skin ~ '^[a-z0-9]+-(boy|girl)$'),
  paid integer not null check (paid > 0),
  created_at timestamptz not null default now(),
  primary key (student_id, skin)
);
create table if not exists public.game_swaps (
  id bigint generated always as identity primary key,
  student_id text not null references public.students(id) on delete cascade,
  week_start date not null,
  coins integer not null check (coins > 0),
  points integer not null check (points > 0),
  created_at timestamptz not null default now()
);
create index if not exists game_swaps_student on public.game_swaps (student_id, week_start);
alter table public.game_hero add column if not exists skin text;

alter table public.game_shop_settings enable row level security;
alter table public.game_skins enable row level security;
alter table public.game_swaps enable row level security;
revoke all on public.game_shop_settings, public.game_skins, public.game_swaps from anon, authenticated;

create or replace function private.game_shop_owner() returns boolean
language sql stable security definer set search_path to '' as $$
  select coalesce((select auth.uid()) = '146de0d6-f24c-4b72-b0d0-6e8a53be804a'::uuid and (select private.is_teacher()), false)   -- t_chuang
$$;
create or replace function private.game_shop_cfg() returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_object_agg(item, jsonb_build_object('price', price, 'on', on_sale)), '{}') from public.game_shop_settings
$$;
create or replace function private.game_week_start() returns date
language sql stable set search_path to '' as $$
  select date_trunc('week', private.game_day(now())::timestamp)::date   -- 週一起算、凌晨 5 點換日
$$;

create or replace function public.game_shop_settings_get() returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if not exists (select 1 from public.profiles where id = (select auth.uid()) and role in ('teacher', 'admin')) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object('items', private.game_shop_cfg(), 'canEdit', private.game_shop_owner());
end $$;

create or replace function public.game_shop_settings_save(p_items jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if not private.game_shop_owner() then raise exception '只有指定帳號能改商品設定' using errcode = '42501'; end if;
  update public.game_shop_settings s set price = (e.value->>'price')::int, on_sale = (e.value->>'on')::boolean
    from jsonb_each(p_items) e where e.key = s.item;
  return public.game_shop_settings_get();
end $$;

create or replace function public.game_skin_buy(p_class text, p_skin text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_sid text := (select private.my_student_id()); v_theme text := split_part(p_skin, '-', 1); s record; v_look text;
begin
  if v_sid is null then raise exception 'only students' using errcode = '42501'; end if;
  perform public.game_state(v_sid, p_class);
  select look into v_look from public.game_hero where student_id = v_sid;
  if v_look is null then raise exception '請先選擇角色'; end if;
  if p_skin is null or p_skin !~ '^[a-z0-9]+-(boy|girl)$' then raise exception '沒有這個造型'; end if;
  select * into s from public.game_shop_settings where item = v_theme and kind = 'skin';
  if not found then raise exception '沒有這個造型'; end if;
  if not s.on_sale then raise exception '這個造型已下架'; end if;
  perform pg_advisory_xact_lock(hashtext('game_wallet' || v_sid));
  if exists (select 1 from public.game_skins where student_id = v_sid and skin = p_skin) then raise exception '已經有這個造型了'; end if;
  if private.game_coins(v_sid) < s.price then raise exception '討伐幣不夠'; end if;
  insert into public.game_skins (student_id, skin, paid) values (v_sid, p_skin, s.price);
  if split_part(p_skin, '-', 2) = v_look then update public.game_hero set skin = v_theme where student_id = v_sid; end if;
  return public.game_state(v_sid, p_class);
end $$;

create or replace function public.game_skin_wear(p_class text, p_theme text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_sid text := (select private.my_student_id());
begin
  if v_sid is null then raise exception 'only students' using errcode = '42501'; end if;
  perform public.game_state(v_sid, p_class);
  if coalesce(p_theme, '') <> '' and not exists (select 1 from public.game_skins k join public.game_hero h on h.student_id = k.student_id
      where k.student_id = v_sid and k.skin = p_theme || '-' || h.look) then
    raise exception '目前的角色性別沒有這個造型';
  end if;
  update public.game_hero set skin = nullif(p_theme, '') where student_id = v_sid;
  return public.game_state(v_sid, p_class);
end $$;

create or replace function public.game_swap(p_class text, p_coins integer) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_sid text := (select private.my_student_id()); v_week date := private.game_week_start(); v_used int;
begin
  if v_sid is null then raise exception 'only students' using errcode = '42501'; end if;
  perform public.game_state(v_sid, p_class);
  if p_coins is null or p_coins < 10 or p_coins > 100 or p_coins % 10 <> 0 then raise exception '一次換 10～100 P（10 的倍數）'; end if;
  perform pg_advisory_xact_lock(hashtext('game_wallet' || v_sid));
  select coalesce(sum(coins), 0) into v_used from public.game_swaps where student_id = v_sid and week_start = v_week;
  if v_used + p_coins > 100 then raise exception '每週最多換 100 P，本週已換 % P', v_used; end if;
  if (private.game_wallet(v_sid)->>'balance')::int < p_coins * 10 then raise exception '點數不足，請找老師充值'; end if;
  insert into public.game_ledger (student_id, class_id, amount, reason, by_user)
  values (v_sid, p_class, -p_coins * 10, '換討伐幣', (select auth.uid()));
  insert into public.game_swaps (student_id, week_start, coins, points) values (v_sid, v_week, p_coins, p_coins * 10);
  return public.game_state(v_sid, p_class);
end $$;

revoke all on function public.game_shop_settings_get(), public.game_shop_settings_save(jsonb), public.game_skin_buy(text, text),
  public.game_skin_wear(text, text), public.game_swap(text, integer) from public, anon;
grant execute on function public.game_shop_settings_get(), public.game_shop_settings_save(jsonb), public.game_skin_buy(text, text),
  public.game_skin_wear(text, text), public.game_swap(text, integer) to authenticated;
revoke all on function private.game_shop_owner(), private.game_shop_cfg(), private.game_week_start() from public, anon;

-- 既有函式只改需要的地方；找不到要改的字串就整個中止
do $mig$
declare
  d text;
  procedure_ record;
begin
  for procedure_ in select * from (values
    ('private.game_coins(text)', $a$- coalesce((select sum(coins) from public.game_penalties where student_id = p_sid), 0))::int$a$,
      $b$- coalesce((select sum(coins) from public.game_penalties where student_id = p_sid), 0)
    - coalesce((select sum(paid) from public.game_skins where student_id = p_sid), 0)
    + coalesce((select sum(coins) from public.game_swaps where student_id = p_sid), 0))::int$b$),
    ('private.game_wallet(text)', $a$'converter', coalesce($a$,
      $b$'swapWeek', coalesce((select sum(coins) from public.game_swaps where student_id = p_sid and week_start = private.game_week_start()), 0),
    'converter', coalesce($b$),
    ('public.game_state(text,text)', $a$'coins', private.game_coins(p_student_id),$a$,
      $b$'coins', private.game_coins(p_student_id),
    'shop', private.game_shop_cfg(),
    'skins', coalesce((select jsonb_agg(skin) from public.game_skins where student_id = p_student_id), '[]'),
    'skin', (select skin from public.game_hero where student_id = p_student_id),$b$),
    ('public.game_shop_buy(text,text)', $a$if (private.game_wallet(v_sid)->>'balance')::int < v_price$a$,
      $b$select price into v_price from public.game_shop_settings where item = p_item and on_sale;
  if v_price is null then raise exception '這個商品已下架'; end if;
  if (private.game_wallet(v_sid)->>'balance')::int < v_price$b$),
    ('public.backup_data()', $a$'game_quest_claims', coalesce($a$,
      $b$'game_skins', coalesce((select jsonb_agg(to_jsonb(x)) from public.game_skins x), '[]'),
      'game_swaps', coalesce((select jsonb_agg(to_jsonb(x)) from public.game_swaps x), '[]'),
      'game_shop_settings', coalesce((select jsonb_agg(to_jsonb(x)) from public.game_shop_settings x), '[]'),
      'game_quest_claims', coalesce($b$),
    ('private.take_snapshot()', $a$'game_quest_claims', coalesce($a$,
      $b$'game_skins', coalesce((select jsonb_agg(to_jsonb(x)) from public.game_skins x), '[]'),
      'game_swaps', coalesce((select jsonb_agg(to_jsonb(x)) from public.game_swaps x), '[]'),
      'game_shop_settings', coalesce((select jsonb_agg(to_jsonb(x)) from public.game_shop_settings x), '[]'),
      'game_quest_claims', coalesce($b$)
  ) as v(fn, old, new)
  loop
    d := pg_get_functiondef(procedure_.fn::regprocedure);
    if position(procedure_.new in d) > 0 then continue; end if;
    if position(procedure_.old in d) = 0 then raise exception 'patch target missing in %', procedure_.fn; end if;
    execute replace(d, procedure_.old, procedure_.new);
  end loop;
end $mig$;
