-- 測驗日期：診斷簿匯出的「日期」欄存進 exam_tests.test_date；成績單依日期排序
alter table public.exam_tests add column if not exists test_date date;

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
  select t.id, t.sheet_id, t.subject, t.unit, t.type, t.created_at, t.test_date,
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
                      'subject', t.subject, 'unit', t.unit, 'type', t.type, 'date', t.test_date,
                      'score', c.score, 'mark', c.mark, 'makeup', c.makeup,
                      'requested', exists (select 1 from public.exam_makeup_requests q
                                            where q.sheet_id = s.id and q.student_id = st.student_id
                                              and q.subject = t.subject and q.unit = t.unit and q.type = t.type
                                              and q.kind = case when c.mark = '缺' then 'absent' else 'makeup' end),
                      'classAvg', case when t.n >= 5 then round(t.avg, 1) end)
                      order by t.test_date nulls last, t.subject, t.created_at), '[]'::jsonb)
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

create or replace function public.teacher_import_exam(p_grade text, p_start date, p_end date, p_tests jsonb)
returns uuid language plpgsql security invoker set search_path to '' as $$
declare v_sheet uuid; v_test uuid; t jsonb; v_keep jsonb; v_abs jsonb;
begin
  if not (select private.is_teacher()) then raise exception 'only teachers can import' using errcode = '42501'; end if;
  if p_tests is null or jsonb_typeof(p_tests) <> 'array' or jsonb_array_length(p_tests) not between 1 and 200 then
    raise exception 'tests must contain 1 to 200 items' using errcode = '22023';
  end if;
  insert into public.exam_sheets (class_id, grade, start_date, end_date)
  values ((select private.my_class_id()), p_grade, p_start, p_end)
  on conflict (class_id, grade, start_date, end_date) do update set grade = excluded.grade
  returning id into v_sheet;
  -- 老師在學習通補登的補考成績：重新匯入時保留（診斷簿 CSV 有填補考成績的，以 CSV 為準）
  select coalesce(jsonb_agg(jsonb_build_object('s', t0.subject, 'u', t0.unit, 'y', t0.type, 'st', sc.student_id, 'm', sc.makeup)), '[]'::jsonb)
    into v_keep from public.exam_tests t0 join public.exam_scores sc on sc.test_id = t0.id
   where t0.sheet_id = v_sheet and sc.makeup is not null;
  -- 缺考者在學習通補登的成績（第一次沒考、後來補考）：重新匯入時保留
  select coalesce(jsonb_agg(jsonb_build_object('s', t0.subject, 'u', t0.unit, 'y', t0.type, 'st', sc.student_id, 'sc', sc.score)), '[]'::jsonb)
    into v_abs from public.exam_tests t0 join public.exam_scores sc on sc.test_id = t0.id
   where t0.sheet_id = v_sheet and sc.score is not null
     and exists (select 1 from public.exam_makeup_requests q where q.sheet_id = v_sheet and q.student_id = sc.student_id
                  and q.subject = t0.subject and q.unit = t0.unit and q.type = t0.type and q.kind = 'absent' and q.scored_at is not null);
  delete from public.exam_tests where sheet_id = v_sheet;
  for t in select * from jsonb_array_elements(p_tests) loop
    insert into public.exam_tests (sheet_id, subject, unit, type, test_date)
    values (v_sheet, t->>'subject', t->>'unit', t->>'type', nullif(t->>'date', '')::date) returning id into v_test;
    insert into public.exam_scores (test_id, student_id, score, mark, makeup)
    select v_test, x.student_id, x.score, x.mark, x.makeup
      from jsonb_to_recordset(t->'scores') as x(student_id text, score numeric, mark text, makeup numeric);
  end loop;
  insert into public.exam_scores (test_id, student_id, makeup)
  select nt.id, k.st, k.m from jsonb_to_recordset(v_keep) as k(s text, u text, y text, st text, m numeric)
    join public.exam_tests nt on nt.sheet_id = v_sheet and nt.subject = k.s and nt.unit = k.u and nt.type = k.y
  on conflict (test_id, student_id) do update set makeup = coalesce(public.exam_scores.makeup, excluded.makeup);
  insert into public.exam_scores (test_id, student_id, score)
  select nt.id, k.st, k.sc from jsonb_to_recordset(v_abs) as k(s text, u text, y text, st text, sc numeric)
    join public.exam_tests nt on nt.sheet_id = v_sheet and nt.subject = k.s and nt.unit = k.u and nt.type = k.y
  on conflict (test_id, student_id) do update set score = excluded.score, mark = null
   where public.exam_scores.score is null and public.exam_scores.mark is distinct from 'X';
  return v_sheet;
end $$;
revoke all on function public.teacher_import_exam(text, date, date, jsonb) from public, anon;
grant execute on function public.teacher_import_exam(text, date, date, jsonb) to authenticated;
