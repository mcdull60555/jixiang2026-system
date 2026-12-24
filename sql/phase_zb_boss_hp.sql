-- 週王血量隨全班目前攻擊力調整（正式資料庫已套用：migration game_boss_hp_by_power）
-- 目標：全班每人完成 80% 時，約八成學生出手才打得倒。
-- 血量 = 80% × Σ每位學生（完成 80% 的出手期望傷害）；用目前的等級、轉職、裝備、稱號（不含當週職業加成）。
-- 週末第一下攻擊時寫入 game_boss_weeks 鎖定。
create table if not exists public.game_boss_weeks (
  class_id text not null, week_start date not null, hp numeric not null,
  locked_at timestamptz not null default now(),
  primary key (class_id, week_start));
alter table public.game_boss_weeks enable row level security;
revoke all on public.game_boss_weeks from anon, authenticated;

create or replace function private.game_boss_hp_calc(p_class text, w date)
returns numeric language sql stable security definer set search_path to '' as $function$
  with n as (  -- 每人上週派發數；k = 完成 80% 的項目數
    select student_id, round(0.8 * count(*))::int as k from public.game_tasks
     where class_id = p_class and date between w - 7 and w - 1 group by student_id),
  lv as (
    select n.student_id, n.k,
           private.game_hero_level(n.student_id, private.game_hero_xp(n.student_id, coalesce((
             select sum(least(d.x, 60)) from (select sum(10 + case when g.on_time then 5 else 0 end) x from public.game_tasks g
               where g.done and g.student_id = n.student_id group by g.date) d), 0)::int)) as l
      from n),
  per as (
    select 2 * lv.k                                    -- 每項平均出手 2 下
           * 5 * (1 + least(0.02 * (lv.l - 1), 0.5))   -- 等級
           * (1 + coalesce((select avg(0.03 * least(r - 1, 10)) from generate_series(1, lv.k) r), 0))  -- 連擊
           * (1 + private.game_gear_bonus(lv.student_id)) * (1 + private.game_title_bonus(lv.student_id))
           * (case when exists (select 1 from public.game_hero h where h.student_id = lv.student_id and h.job is not null) then 1.1 else 1 end)
           * 1.112                                     -- KPI 80%：MISS 20.8%、暴擊 40%
           as dmg
      from lv)
  select 0.8 * coalesce(sum(dmg), 0) * (0.95 + 0.01 * (((hashtext(p_class || w::text) % 11) + 11) % 11)) from per
$function$;
revoke all on function private.game_boss_hp_calc(text, date) from public, anon, authenticated;

do $mig$
declare d text; n text; t text;
begin
  d := pg_get_functiondef('private.game_boss(text,text,date,date)'::regprocedure);
  n := replace(d, '(select count(*) from t) * 9 * (0.95 + 0.01 * (((hashtext(p_class || w::text) % 11) + 11) % 11)),',
    'coalesce((select b.hp from public.game_boss_weeks b where b.class_id = p_class and b.week_start = w), private.game_boss_hp_calc(p_class, w)),');
  if n = d then raise exception 'boss not changed'; end if;
  execute n;
  d := pg_get_functiondef('public.game_attack(text,date)'::regprocedure);
  n := replace(d, 'insert into public.game_attacks as a',
    'insert into public.game_boss_weeks (class_id, week_start, hp) values (p_class, p_week, private.game_boss_hp_calc(p_class, p_week)) on conflict do nothing;
  insert into public.game_attacks as a');
  if n = d then raise exception 'attack not changed'; end if;
  execute n;
  foreach t in array array['public.backup_data()', 'private.take_snapshot()'] loop
    d := pg_get_functiondef(t::regprocedure);
    n := replace(d, '''game_tasks'', coalesce(', '''game_boss_weeks'', coalesce((select jsonb_agg(to_jsonb(x)) from public.game_boss_weeks x), ''[]''),
      ''game_tasks'', coalesce(');
    if n = d then raise exception 'backup not changed: %', t; end if;
    execute n;
  end loop;
end $mig$;
