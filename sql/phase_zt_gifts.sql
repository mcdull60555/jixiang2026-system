-- 老師禮包：老師設定名稱與討伐幣／碎片「總數」，送出時就依上週表現分好每人份量，學生自己打開
create table if not exists public.game_gifts (
  id bigint generated always as identity primary key,
  class_id text not null references public.classes(id) on delete cascade,
  name text not null,
  coins int not null default 0,
  shards int not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists public.game_gift_shares (
  gift_id bigint not null references public.game_gifts(id) on delete cascade,
  student_id text not null references public.students(id) on delete cascade,
  coins int not null default 0,
  shards int not null default 0,
  opened_at timestamptz,
  primary key (gift_id, student_id)
);
create index if not exists game_gift_shares_student on public.game_gift_shares (student_id);
alter table public.game_gifts enable row level security;
alter table public.game_gift_shares enable row level security;
revoke all on public.game_gifts, public.game_gift_shares from anon, authenticated;

-- 分配：上週完成 0% 的拿 0；其他人每種至少 1（上週沒有派發的拿 1 起），剩下的依上週表現（完成項目數 × 完成率，週二前完成）× 0.8～1.2 隨機比例分，加總剛好等於總數
create or replace function private.game_gift_split(p_class text, p_coins int, p_shards int)
returns table(student_id text, name text, done int, total int, coins int, shards int)
language sql volatile set search_path to '' as $$
  with w as (select private.game_week_start() - 7 as mon),
  base as (
    select cs.student_id, s.name,
      count(t.task_id) filter (where t.done and private.game_day(t.done_at) <= w.mon + 8)::int as done,
      count(t.task_id)::int as total
    from public.class_students cs
    join public.students s on s.id = cs.student_id
    cross join w
    left join public.game_tasks t on t.student_id = cs.student_id and t.class_id = cs.class_id and t.date between w.mon and w.mon + 6
    where cs.class_id = p_class
    group by cs.student_id, s.name),
  weighted as (select b.*, not (b.total > 0 and b.done = 0) as elig,
      coalesce(b.done::numeric * b.done / nullif(b.total, 0), 0) * (0.8 + random() * 0.4)::numeric as wt from base b),
  norm as (select x.*, case when not x.elig then 0 when sum(x.wt) over () = 0 then 1 else x.wt end as v from weighted x),
  part as (select n.*, coalesce(n.v / nullif(sum(n.v) over (), 0), 0) as p, count(*) filter (where n.elig) over () as cnt from norm n),
  raw as (select part.*, greatest(p_coins - cnt, 0) * p as rc, greatest(p_shards - cnt, 0) * p as rs from part),
  ranked as (select raw.*,
      row_number() over (order by rc - floor(rc) desc, elig desc, random()) as kc,
      row_number() over (order by rs - floor(rs) desc, elig desc, random()) as ks,
      greatest(p_coins - cnt, 0) - sum(floor(rc)) over () as lc,
      greatest(p_shards - cnt, 0) - sum(floor(rs)) over () as ls
    from raw)
  select student_id, name, done, total,
    case when elig and p_coins > 0 then 1 + floor(rc)::int + (kc <= lc)::int else 0 end,
    case when elig and p_shards > 0 then 1 + floor(rs)::int + (ks <= ls)::int else 0 end
  from ranked $$;

create or replace function private.game_gift_check(p_class text, p_coins int, p_shards int) returns void
language plpgsql set search_path to '' as $$
declare n int; m int;
begin
  if p_class is null or not coalesce((select private.is_teacher()), false) then raise exception 'not allowed' using errcode = '42501'; end if;
  select count(*) into n from public.class_students where class_id = p_class;
  -- m＝拿得到的人數（上週有派發但完成 0 項的不算）
  select count(*) into m from private.game_gift_split(p_class, 1, 1) x where x.coins > 0;
  if n = 0 then raise exception '班級沒有學生'; end if;
  if p_coins is null or p_shards is null or p_coins < 0 or p_shards < 0 or p_coins > 100000 or p_shards > 10000 or p_coins + p_shards = 0 then
    raise exception '請輸入討伐幣或碎片的總數';
  end if;
  if (p_coins > 0 and p_coins < m) or (p_shards > 0 and p_shards < m) then
    raise exception '總數至少要 %（有 % 人拿得到，每人至少 1）', m, m;
  end if;
end $$;

-- 試算：只回傳分配結果，不寫入
create or replace function public.game_gift_preview(p_coins int, p_shards int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_cls text := (select private.my_class_id());
begin
  perform private.game_gift_check(v_cls, p_coins, p_shards);
  return (select jsonb_agg(to_jsonb(x) - 'student_id' order by x.coins + x.shards desc, x.name) from private.game_gift_split(v_cls, p_coins, p_shards) x);
end $$;

create or replace function public.game_gift_list() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_cls text := (select private.my_class_id());
begin
  if v_cls is null or not coalesce((select private.is_teacher()), false) then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'coins', g.coins, 'shards', g.shards,
      'date', private.game_day(g.created_at),
      'list', (select jsonb_agg(jsonb_build_object('name', s.name, 'coins', x.coins, 'shards', x.shards, 'opened', x.opened_at is not null) order by x.coins + x.shards desc, s.name)
          from public.game_gift_shares x join public.students s on s.id = x.student_id where x.gift_id = g.id)) order by g.id desc)
    from (select * from public.game_gifts where class_id = v_cls order by id desc limit 10) g), '[]');
end $$;

create or replace function public.game_gift_send(p_name text, p_coins int, p_shards int) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_cls text := (select private.my_class_id()); v_id bigint; v_name text := btrim(coalesce(p_name, ''));
begin
  perform private.game_gift_check(v_cls, p_coins, p_shards);
  if v_name = '' or length(v_name) > 30 then raise exception '請輸入禮包名稱（30 字以內）'; end if;
  insert into public.game_gifts (class_id, name, coins, shards) values (v_cls, v_name, p_coins, p_shards) returning id into v_id;
  insert into public.game_gift_shares (gift_id, student_id, coins, shards)
    select v_id, x.student_id, x.coins, x.shards from private.game_gift_split(v_cls, p_coins, p_shards) x;
  return public.game_gift_list();
end $$;

create or replace function public.game_gift_open(p_class text, p_gift bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_sid text := (select private.my_student_id());
begin
  if v_sid is null then raise exception 'only students' using errcode = '42501'; end if;
  update public.game_gift_shares x set opened_at = now() from public.game_gifts g
   where g.id = x.gift_id and g.id = p_gift and g.class_id = p_class and x.student_id = v_sid and x.opened_at is null;
  if not found then raise exception '這個禮包不能打開或已經打開了'; end if;
  return public.game_state(v_sid, p_class);
end $$;

revoke all on function private.game_gift_split(text, int, int), private.game_gift_check(text, int, int) from public, anon, authenticated;
revoke all on function public.game_gift_preview(int, int), public.game_gift_list(), public.game_gift_send(text, int, int), public.game_gift_open(text, bigint) from public, anon;
grant execute on function public.game_gift_preview(int, int), public.game_gift_list(), public.game_gift_send(text, int, int), public.game_gift_open(text, bigint) to authenticated;

-- 已打開的禮包計入討伐幣與當月碎片；game_state 帶出禮包；備份納入
do $mig$
declare r record; d text;
begin
  for r in select * from (values
    ('private.game_coins(text)',
      $a$+ coalesce((select sum(coins) from public.game_swaps where student_id = p_sid), 0))::int$a$,
      $b$+ coalesce((select sum(coins) from public.game_swaps where student_id = p_sid), 0)
    + coalesce((select sum(coins) from public.game_gift_shares where student_id = p_sid and opened_at is not null), 0))::int$b$),
    ('private.game_bucket(text,date)',
      $a$  have := greatest(have
$a$,
      $b$  select have + coalesce(sum(shards), 0), found_any or coalesce(sum(shards), 0) > 0 into have, found_any
    from public.game_gift_shares where student_id = p_sid and opened_at is not null
     and date_trunc('month', private.game_day(opened_at))::date = p_month;
  have := greatest(have
$b$),
    ('public.game_state(text,text)',
      $a$from public.game_claims c where c.student_id = p_student_id), '[]'));$a$,
      $b$from public.game_claims c where c.student_id = p_student_id), '[]')
        || coalesce((select jsonb_agg(jsonb_build_object('week', private.game_day(x.opened_at), 'shards', x.shards, 'gift', true))
            from public.game_gift_shares x where x.student_id = p_student_id and x.opened_at is not null and x.shards > 0), '[]'),
    'gifts', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'opened', x.opened_at is not null,
            'coins', case when x.opened_at is not null then x.coins end, 'shards', case when x.opened_at is not null then x.shards end) order by g.id desc)
        from public.game_gift_shares x join public.game_gifts g on g.id = x.gift_id
        where x.student_id = p_student_id and g.class_id = p_class and (x.opened_at is null or x.opened_at > now() - interval '3 days')), '[]'));$b$),
    ('public.backup_data()', $a$'game_quest_claims', coalesce($a$,
      $b$'game_gifts', coalesce((select jsonb_agg(to_jsonb(x)) from public.game_gifts x), '[]'),
      'game_gift_shares', coalesce((select jsonb_agg(to_jsonb(x)) from public.game_gift_shares x), '[]'),
      'game_quest_claims', coalesce($b$),
    ('private.take_snapshot()', $a$'game_quest_claims', coalesce($a$,
      $b$'game_gifts', coalesce((select jsonb_agg(to_jsonb(x)) from public.game_gifts x), '[]'),
      'game_gift_shares', coalesce((select jsonb_agg(to_jsonb(x)) from public.game_gift_shares x), '[]'),
      'game_quest_claims', coalesce($b$)
  ) as v(fn, old, new)
  loop
    d := pg_get_functiondef(r.fn::regprocedure);
    if position(r.new in d) > 0 then continue; end if;
    if position(r.old in d) = 0 then raise exception 'patch target missing in %', r.fn; end if;
    execute replace(d, r.old, r.new);
  end loop;
end $mig$;
