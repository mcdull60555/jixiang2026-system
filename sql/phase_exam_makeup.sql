-- 基翔學習通：學生登記補考（接在 phase_exam.sql 之後）
-- 登記用「成績單＋科目＋單元＋類型＋學生」識別，不用 test id：老師重新匯入診斷簿時 test 會重建，登記不能跟著消失。
create table public.exam_makeup_requests (
  sheet_id   uuid not null references public.exam_sheets(id) on delete cascade,
  student_id text not null references public.students(id) on delete cascade,
  subject    text not null,
  unit       text not null,
  type       text not null,
  created_at timestamptz not null default now(),
  primary key (sheet_id, student_id, subject, unit, type)
);
alter table public.exam_makeup_requests enable row level security;
revoke all on public.exam_makeup_requests from anon;
grant select, insert, update, delete on public.exam_makeup_requests to authenticated;

-- 老師只能讀寫自己班的登記（透過成績單的班級限制）；學生沒有任何政策，只能走下面的函式
create policy exam_makeup_teacher on public.exam_makeup_requests for all to authenticated
  using      (exists (select 1 from public.exam_sheets s where s.id = sheet_id))
  with check (exists (select 1 from public.exam_sheets s where s.id = sheet_id));

create or replace function private.exam_report(p_sid text, p_all boolean)
returns jsonb language sql stable security definer set search_path to '' as $$
with me as (select p_sid as sid),
sheets as (                         -- 已發布、自己班級、而且自己有成績紀錄
  select s.* from public.exam_sheets s, me
   where (s.published or p_all)
     and exists (select 1 from public.class_students cs where cs.class_id = s.class_id and cs.student_id = me.sid)
     and exists (select 1 from public.exam_scores x join public.exam_tests t on t.id = x.test_id
                  where t.sheet_id = s.id and x.student_id = me.sid)
),
tstat as (
  select t.id, t.sheet_id, t.subject, t.unit, t.type, t.created_at,
         count(x.score) as n, avg(x.score) as avg
    from public.exam_tests t
    join sheets s on s.id = t.sheet_id
    left join public.exam_scores x on x.test_id = t.id
   group by t.id
),
roster as (
  select distinct t.sheet_id, x.student_id
    from public.exam_scores x join tstat t on t.id = x.test_id
),
cell as (                           -- 別人有分數、自己空白＝缺考
  select r.sheet_id, r.student_id, t.id as test_id, x.score, x.makeup,
         case when x.mark is not null then x.mark
              when x.score is null and t.n > 0 then '缺' end as mark
    from roster r
    join tstat t on t.sheet_id = r.sheet_id
    left join public.exam_scores x on x.test_id = t.id and x.student_id = r.student_id
),
stu as (
  select sheet_id, student_id, avg(score) as avg,
         count(*) filter (where mark = '缺') as absent
    from cell group by sheet_id, student_id
),
cls as (                            -- 全班平均：各人平均再平均，至少 5 人有分數才給
  select sheet_id, count(avg) as n, avg(avg) as a from stu group by sheet_id
),
ranked as (
  select sheet_id, student_id,
         rank() over (partition by sheet_id order by round(avg, 6) desc) as rk
    from stu where absent = 0 and avg is not null
)
select coalesce(jsonb_agg(jsonb_build_object(
         'id', s.id, 'grade', s.grade, 'start', s.start_date, 'end', s.end_date,
         'published', s.published, 'top', s.top_score, 'pass', s.pass_score, 'comment', s.comment,
         'avg', round(st.avg, 2),
         'classAvgAll', case when cl.n >= 5 then round(cl.a, 1) end,
         'rank', case when r.rk <= 3 then r.rk end,
         'tests', (select coalesce(jsonb_agg(jsonb_build_object(
                      'subject', t.subject, 'unit', t.unit, 'type', t.type,
                      'score', c.score, 'mark', c.mark, 'makeup', c.makeup,
                      'requested', exists (select 1 from public.exam_makeup_requests q
                                            where q.sheet_id = s.id and q.student_id = st.student_id
                                              and q.subject = t.subject and q.unit = t.unit and q.type = t.type),
                      'classAvg', case when t.n >= 5 then round(t.avg, 1) end)
                      order by t.subject, t.created_at), '[]'::jsonb)
                    from tstat t
                    join cell c on c.test_id = t.id and c.student_id = st.student_id
                   where t.sheet_id = s.id))
       order by s.end_date desc, s.start_date desc), '[]'::jsonb)
  from sheets s
  join me on true
  join stu st on st.sheet_id = s.id and st.student_id = me.sid
  left join ranked r on r.sheet_id = s.id and r.student_id = me.sid
  left join cls cl on cl.sheet_id = s.id
$$;
revoke all on function private.exam_report(text, boolean) from public, anon, authenticated;

-- 學生登記（或取消）補考：只能是自己、已發布成績單裡「未達標或缺考、還沒補考通過」的測驗
create or replace function public.student_request_makeup(p_sheet uuid, p_subject text, p_unit text, p_type text, p_cancel boolean default false)
returns boolean language plpgsql security definer set search_path to '' as $$
declare v_sid text := (select private.my_student_id()); v_pass numeric; v_test uuid;
        v_score numeric; v_mark text; v_makeup numeric; v_others boolean;
begin
  if v_sid is null then raise exception 'students only' using errcode = '42501'; end if;
  select s.pass_score into v_pass from public.exam_sheets s
   where s.id = p_sheet and s.published
     and exists (select 1 from public.class_students cs where cs.class_id = s.class_id and cs.student_id = v_sid)
     and exists (select 1 from public.exam_scores x join public.exam_tests t on t.id = x.test_id
                  where t.sheet_id = s.id and x.student_id = v_sid);
  if not found then raise exception 'sheet not available' using errcode = '42501'; end if;
  select t.id into v_test from public.exam_tests t
   where t.sheet_id = p_sheet and t.subject = p_subject and t.unit = p_unit and t.type = p_type;
  if v_test is null then raise exception 'test not found' using errcode = '22023'; end if;
  if p_cancel then
    delete from public.exam_makeup_requests
     where sheet_id = p_sheet and student_id = v_sid and subject = p_subject and unit = p_unit and type = p_type;
    return false;
  end if;
  select x.score, x.mark, x.makeup into v_score, v_mark, v_makeup
    from public.exam_scores x where x.test_id = v_test and x.student_id = v_sid;
  select exists (select 1 from public.exam_scores y where y.test_id = v_test and y.score is not null) into v_others;
  if coalesce(v_mark = 'X', false) or coalesce(v_makeup >= v_pass, false)
     or not (coalesce(v_mark = '缺', false) or (v_mark is null and v_score is null and v_others) or coalesce(v_score < v_pass, false)) then
    raise exception 'no makeup needed' using errcode = '22023';
  end if;
  insert into public.exam_makeup_requests (sheet_id, student_id, subject, unit, type)
  values (p_sheet, v_sid, p_subject, p_unit, p_type) on conflict do nothing;
  return true;
end $$;
revoke all on function public.student_request_makeup(uuid, text, text, text, boolean) from public, anon;
grant execute on function public.student_request_makeup(uuid, text, text, text, boolean) to authenticated;
