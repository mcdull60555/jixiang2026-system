-- 暴擊／MISS 改看「上週 KPI」（週一～週日派發、當週二前完成），不再看當天完成率。
-- KPI 0% → 暴擊 0%、MISS 100%；100% → 暴擊 50%、MISS 1%；中間按比例。上週沒派作業以 80% 計。
create or replace function private.game_swings(p_class text, w date, v_today date)
returns table(student_id text, task_id text, done_at timestamptz, k integer, kind text, p numeric)
language sql stable security definer set search_path to '' as $function$
  with t as (
    select g.task_id, g.student_id, g.date, g.done, g.done_at from public.game_tasks g
     where g.class_id = p_class and g.date between w and w + 6 and g.date <= v_today),
  rate as (
    select st.student_id,
           coalesce((count(*) filter (where g.done and private.game_day(g.done_at) <= w + 1))::numeric
                    / nullif(count(g.task_id), 0), 0.8) as q
      from (select distinct t.student_id from t) st
      left join public.game_tasks g on g.student_id = st.student_id and g.class_id = p_class
                                   and g.date between w - 7 and w - 1
     group by st.student_id),
  lv as (
    select d.student_id, private.game_hero_level(d.student_id, private.game_hero_xp(d.student_id, coalesce(sum(least(d.x, 60)), 0)::int)) l, private.game_gear_bonus(d.student_id) gb, private.game_title_bonus(d.student_id) tb from (
      select g.student_id, sum(10 + case when g.on_time then 5 else 0 end) x from public.game_tasks g
       where g.done and g.student_id in (select t.student_id from t) group by g.student_id, g.date) d group by d.student_id),
  hit as (
    select t.student_id, t.task_id, t.done_at,
           5 * (1 + least(0.02 * (coalesce(lv.l, 1) - 1), 0.5))
             * (1 + 0.03 * least(row_number() over (partition by t.student_id order by t.done_at, t.task_id) - 1, 10)) * (1 + coalesce(lv.gb, 0)) * (1 + coalesce(lv.tb, 0))
             * (case when exists (select 1 from public.game_hero h where h.student_id = t.student_id and h.job is not null) then 1.1 else 1 end)
             * (case when exists (select 1 from public.game_hero h where h.student_id = t.student_id and h.job = private.game_week_job(w)) then 1 + private.game_job_pct(t.student_id, p_class, w) / 100.0 else 1 end) as base
      from t left join lv on lv.student_id = t.student_id where t.done),
  s as (
    select h.student_id, h.task_id, h.done_at, n.k::int as k, h.base,
           100 - 99 * rate.q as miss, 50 * rate.q as crit,
           ((hashtext(h.task_id || 'r' || n.k) % 100) + 100) % 100 as r,
           ((hashtext(h.task_id || 'v' || n.k) % 31) + 31) % 31 as v
      from hit h join rate on rate.student_id = h.student_id,
           generate_series(1, 1 + ((hashtext(h.task_id || 'n') % 3) + 3) % 3) n(k))
  select s.student_id, s.task_id, s.done_at, s.k,
         case when s.r < s.miss then 'miss' when s.r < s.miss + s.crit then 'crit' else 'hit' end,
         case when s.r < s.miss then 0 else s.base * (0.85 + 0.01 * s.v) * (case when s.r < s.miss + s.crit then 1.8 else 1 end) end
    from s
$function$;
