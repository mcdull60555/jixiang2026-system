-- 今日事今日畢改用學生送出審核的時間；被退回待訂正有隔一個上課日補完成的機會。清空欠帳到下週二前結算
alter table public.game_tasks add column if not exists first_submit timestamptz,
  add column if not exists sub_at timestamptz, add column if not exists returned_at timestamptz;

-- 送出紀錄只留 7 天，所以把「第一次送出／最後送出／被退回」的時間記在 game_tasks
create or replace function private.game_stamp() returns trigger language plpgsql security definer set search_path to '' as
$$
declare t public.tasks%rowtype;
begin
  select * into t from public.tasks k where k.id = new.task_id;
  if not new.done then new.done_at := null;
  elsif tg_op = 'INSERT' or not old.done then new.done_at := coalesce(t.done_at, t.reviewed_at, now());
  else new.done_at := old.done_at;
  end if;
  if t.teacher_status = '待訂正' then new.returned_at := t.reviewed_at; end if;
  if t.submitted_at is not null then
    new.first_submit := coalesce(new.first_submit, t.submitted_at); new.sub_at := t.submitted_at;
  elsif not new.done and new.returned_at is null then   -- 還沒審核就收回：當作沒送過
    new.first_submit := null; new.sub_at := null;
  end if;
  return new;
end $$;

alter table public.game_tasks disable trigger game_stamp;
update public.game_tasks g set
  first_submit = coalesce((select min(l.at) from public.submit_log l where l.task_id = g.task_id and l.action = 'submit'), t.submitted_at),
  sub_at = t.submitted_at,
  returned_at = coalesce((select max(l.at) from public.submit_log l where l.task_id = g.task_id and l.action = 'review' and l.status = '待訂正'),
                         case when t.teacher_status = '待訂正' then t.reviewed_at end)
  from public.tasks t where t.id = g.task_id;
alter table public.game_tasks enable trigger game_stamp;

create or replace function private.game_quests(p_sid text, p_now timestamptz default now()) returns jsonb
language sql stable set search_path to '' as
$$
with d as (select private.game_day(p_now) as today),
wk as (select today - (extract(isodow from today)::int - 1) - 7 * n as w, today, n from d, generate_series(0, 1) n),
g as (select x.date, x.done, x.done_at, x.returned_at,
             case when x.returned_at is not null and (x.first_submit is null or x.first_submit > x.returned_at)
                  then x.returned_at else coalesce(x.first_submit, x.done_at) end as first_at,
             case when x.sub_at > x.returned_at then x.sub_at else x.done_at end as fix_at
        from public.game_tasks x where x.student_id = p_sid),
late as (select exists (select 1 from public.tasks t, d where t.student_id = p_sid and t.teacher_status <> '已完成' and not t.pending_review
           and d.today > private.add_school_days(
                 case when t.teacher_status = '待訂正' and t.reviewed_at is not null
                      then greatest(t.date, private.game_day(t.reviewed_at)) else t.date end, 2)) as v),
q as (
  select wk.w, wk.n, wk.today, 1 as o, 'ontime' as key, 5 as need,
         (select count(*) from g where g.done and private.game_day(g.done_at) between wk.w and wk.w + 6
             and private.game_day(g.done_at) <= private.add_school_days(g.date, 2))::int as have
    from wk
  union all
  select wk.w, wk.n, wk.today, 2, 'sameday', 2,
         (select count(*) from (select g.date from g where g.date between wk.w and wk.w + 6 group by g.date
            having bool_and(coalesce(g.done and private.game_day(g.first_at) <= g.date
              and (g.returned_at is null or private.game_day(g.fix_at) <= private.add_school_days(private.game_day(g.returned_at), 1)), false))) x)::int
    from wk
  union all
  select wk.w, wk.n, wk.today, 3, 'clear', 1,
         (case when wk.today >= wk.w + 5 and not (select v from late)
                and exists (select 1 from g where g.date between wk.w and wk.w + 6) then 1 else 0 end)
    from wk),
r as (select q.*, c.key is not null as claimed,
             c.key is null and q.have >= q.need and q.today <= q.w + 8 as can
        from q left join public.game_quest_claims c on c.student_id = p_sid and c.week_start = q.w and c.key = q.key)
select coalesce(jsonb_agg(jsonb_build_object('weekStart', w, 'key', key, 'have', least(have, need), 'need', need,
         'claimed', claimed, 'canClaim', can) order by n, o), '[]')
  from r where n = 0 or can
$$;
