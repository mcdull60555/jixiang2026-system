-- 每週任務（以老師審核通過時間 tasks.reviewed_at 判定，每項 5 P）
create table if not exists public.game_quest_claims (
  student_id text not null, week_start date not null, key text not null, coins int not null default 5,
  claimed_at timestamptz not null default now(), primary key (student_id, week_start, key));
alter table public.game_quest_claims enable row level security;
revoke all on public.game_quest_claims from anon, authenticated;

create or replace function private.game_quests(p_sid text, p_now timestamptz default now()) returns jsonb
language sql stable set search_path to '' as
$$
with d as (select private.game_day(p_now) as today),
wk as (select today - (extract(isodow from today)::int - 1) - 7 * n as w, today, n from d, generate_series(0, 1) n),
t as (select k.date, k.teacher_status, k.pending_review, k.reviewed_at,
             case when k.teacher_status = '已完成' then private.game_day(k.reviewed_at) end as ok_day
        from public.tasks k where k.student_id = p_sid),
late as (select exists (select 1 from t, d where t.teacher_status <> '已完成' and not t.pending_review
           and d.today > private.add_school_days(
                 case when t.teacher_status = '待訂正' and t.reviewed_at is not null
                      then greatest(t.date, private.game_day(t.reviewed_at)) else t.date end, 2)) as v),
q as (
  select wk.w, wk.n, wk.today, 1 as o, 'ontime' as key, 5 as need,
         (select count(*) from t where t.ok_day between wk.w and wk.w + 6 and t.ok_day <= private.add_school_days(t.date, 2))::int as have
    from wk
  union all
  select wk.w, wk.n, wk.today, 2, 'sameday', 2,
         (select count(*) from (select t.date from t where t.date between wk.w and wk.w + 6 group by t.date
            having bool_and(coalesce(t.ok_day <= t.date, false))) x)::int
    from wk
  union all
  select wk.w, wk.n, wk.today, 3, 'clear', 1,
         (case when wk.today >= wk.w + 5 and not (select v from late)
                and exists (select 1 from t where t.date between wk.w and wk.w + 6) then 1 else 0 end)
    from wk),
r as (select q.*, c.key is not null as claimed,
             c.key is null and q.have >= q.need and q.today <= q.w + 8 as can
        from q left join public.game_quest_claims c on c.student_id = p_sid and c.week_start = q.w and c.key = q.key)
select coalesce(jsonb_agg(jsonb_build_object('weekStart', w, 'key', key, 'have', least(have, need), 'need', need,
         'claimed', claimed, 'canClaim', can) order by n, o), '[]')
  from r where n = 0 or can
$$;

create or replace function public.game_quest_claim(p_class text, p_week date, p_key text) returns jsonb
language plpgsql security definer set search_path to '' as
$$
declare v_sid text := (select private.my_student_id());
begin
  if v_sid is null then raise exception 'only students can claim' using errcode = '42501'; end if;
  perform public.game_state(v_sid, p_class);
  if not exists (select 1 from jsonb_array_elements(private.game_quests(v_sid)) x
      where (x->>'weekStart')::date = p_week and x->>'key' = p_key and (x->>'canClaim')::boolean) then
    raise exception '目前還不能領取';
  end if;
  insert into public.game_quest_claims (student_id, week_start, key) values (v_sid, p_week, p_key) on conflict do nothing;
  return public.game_state(v_sid, p_class);
end $$;
revoke all on function public.game_quest_claim(text, date, text) from public, anon;
grant execute on function public.game_quest_claim(text, date, text) to authenticated;

do $mig$
declare f record; d text;
  edits text[][] := array[
    ['private.game_coins(text)', '- 50 * (select count(*) from public.game_converts where student_id = p_sid))',
     '- 50 * (select count(*) from public.game_converts where student_id = p_sid)
    + coalesce((select sum(coins) from public.game_quest_claims where student_id = p_sid), 0))'],
    ['public.game_state(text,text)', '''spent'', coalesce(', '''quests'', private.game_quests(p_student_id),
    ''spent'', coalesce(']];
begin
  for i in 1 .. array_length(edits, 1) loop
    d := pg_get_functiondef(edits[i][1]::regprocedure);
    if position(edits[i][2] in d) = 0 then raise exception 'pattern not found: %', edits[i][1]; end if;
    execute replace(d, edits[i][2], edits[i][3]);
  end loop;
  -- 備份與每日快照一併收
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname in ('public', 'private') and p.proname in ('backup_data', 'take_snapshot') loop
    d := pg_get_functiondef(f.oid);
    if position('''game_boss_weeks'', coalesce(' in d) = 0 then raise exception 'backup pattern not found'; end if;
    execute replace(d, '''game_boss_weeks'', coalesce(',
      '''game_quest_claims'', coalesce((select jsonb_agg(to_jsonb(x)) from public.game_quest_claims x), ''[]''),
      ''game_boss_weeks'', coalesce(');
  end loop;
end $mig$;
