-- 缺考與補考分開：缺考＝第一次沒考，後來補考的分數就是他的成績（寫在成績欄）；
-- 成績未達標（含缺考補考後）才有「一次」補考機會（寫在補考欄）。登記用 kind 區分兩種。
begin;

alter table public.exam_makeup_requests add column if not exists kind text not null default 'makeup' check (kind in ('absent','makeup'));
alter table public.exam_makeup_requests drop constraint if exists exam_makeup_requests_pkey;
alter table public.exam_makeup_requests add primary key (sheet_id, student_id, subject, unit, type, kind);
-- 既有的登記：目前成績是缺考的，改標成 absent
update public.exam_makeup_requests r set kind = 'absent'
 where exists (select 1 from public.exam_tests t join public.exam_scores x on x.test_id = t.id
                where t.sheet_id = r.sheet_id and t.subject = r.subject and t.unit = r.unit and t.type = r.type
                  and x.student_id = r.student_id and (x.mark = '缺' or x.score is null));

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
                                              and q.subject = t.subject and q.unit = t.unit and q.type = t.type
                                              and q.kind = case when c.mark = '缺' then 'absent' else 'makeup' end),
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

create or replace function public.student_request_makeup(p_sheet uuid, p_subject text, p_unit text, p_type text, p_cancel boolean default false)
returns boolean language plpgsql security definer set search_path to '' as $$
declare v_sid text := (select private.my_student_id()); v_pass numeric; v_test uuid;
        v_score numeric; v_mark text; v_makeup numeric; v_others boolean; v_kind text;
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
  if p_subject = '數學' then v_pass := 85; end if;   -- 數學 85 分達標，其他科目用成績單的達標分
  select x.score, x.mark, x.makeup into v_score, v_mark, v_makeup
    from public.exam_scores x where x.test_id = v_test and x.student_id = v_sid;
  select exists (select 1 from public.exam_scores y where y.test_id = v_test and y.score is not null) into v_others;
  -- 缺考：第一次沒考，補考成績算他的成績（absent）；已有成績但未達標：有一次補考機會（makeup）
  if coalesce(v_mark = 'X', false) or v_makeup is not null then v_kind := null;
  elsif coalesce(v_mark = '缺', false) or (v_mark is null and v_score is null and v_others) then v_kind := 'absent';
  elsif coalesce(v_score < v_pass, false) then v_kind := 'makeup';
  end if;
  if p_cancel then
    delete from public.exam_makeup_requests
     where sheet_id = p_sheet and student_id = v_sid and subject = p_subject and unit = p_unit and type = p_type
       and kind = coalesce(v_kind, kind) and scored_at is null;
    return false;
  end if;
  if v_kind is null then raise exception 'no makeup needed' using errcode = '22023'; end if;
  insert into public.exam_makeup_requests (sheet_id, student_id, subject, unit, type, kind)
  values (p_sheet, v_sid, p_subject, p_unit, p_type, v_kind) on conflict do nothing;
  return true;
end $$;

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
    insert into public.exam_tests (sheet_id, subject, unit, type)
    values (v_sheet, t->>'subject', t->>'unit', t->>'type') returning id into v_test;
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

drop function if exists public.teacher_set_makeup(uuid, text, text, text, text, numeric);
create or replace function public.teacher_set_makeup(p_sheet uuid, p_subject text, p_unit text, p_type text, p_student text, p_score numeric, p_kind text default 'makeup')
returns void language plpgsql security invoker set search_path to '' as $$
declare v_test uuid; v_top numeric; v_cur numeric; v_at timestamptz; v_reg boolean;
begin
  if not (select private.is_teacher()) then raise exception 'only teachers' using errcode = '42501'; end if;
  if p_kind not in ('absent', 'makeup') then raise exception 'bad kind' using errcode = '22023'; end if;
  select s.top_score into v_top from public.exam_sheets s where s.id = p_sheet and s.class_id = (select private.my_class_id());
  if not found then raise exception 'sheet not found' using errcode = '22023'; end if;
  if p_score is null or p_score < 0 or p_score > v_top then raise exception 'score out of range' using errcode = '22023'; end if;
  select true, r.scored_at into v_reg, v_at from public.exam_makeup_requests r
   where r.sheet_id = p_sheet and r.student_id = p_student and r.subject = p_subject and r.unit = p_unit and r.type = p_type and r.kind = p_kind;
  if v_reg is null then raise exception 'not registered' using errcode = '22023'; end if;
  select t.id into v_test from public.exam_tests t where t.sheet_id = p_sheet and t.subject = p_subject and t.unit = p_unit and t.type = p_type;
  if v_test is null then raise exception 'test not found' using errcode = '22023'; end if;
  if p_kind = 'absent' then
    select x.score into v_cur from public.exam_scores x where x.test_id = v_test and x.student_id = p_student;
  else
    select x.makeup into v_cur from public.exam_scores x where x.test_id = v_test and x.student_id = p_student;
  end if;
  -- 已經輸入過：只有在這個工具登記後 5 天內可以修改
  if v_cur is not null and (v_at is null or v_at < now() - interval '5 days') then raise exception 'locked' using errcode = '22023'; end if;
  if p_kind = 'absent' then
    insert into public.exam_scores (test_id, student_id, score) values (v_test, p_student, p_score)
    on conflict (test_id, student_id) do update set score = excluded.score, mark = null, updated_at = now();
  else
    insert into public.exam_scores (test_id, student_id, makeup) values (v_test, p_student, p_score)
    on conflict (test_id, student_id) do update set makeup = excluded.makeup, updated_at = now();
  end if;
  update public.exam_makeup_requests r set scored_at = case when v_cur is null then now() else r.scored_at end
   where r.sheet_id = p_sheet and r.student_id = p_student and r.subject = p_subject and r.unit = p_unit and r.type = p_type and r.kind = p_kind;
end $$;
revoke all on function public.teacher_set_makeup(uuid, text, text, text, text, numeric, text) from public, anon;
grant execute on function public.teacher_set_makeup(uuid, text, text, text, text, numeric, text) to authenticated;

revoke all on function public.teacher_import_exam(text, date, date, jsonb) from public, anon;
grant execute on function public.teacher_import_exam(text, date, date, jsonb) to authenticated;
revoke all on function public.student_request_makeup(uuid, text, text, text, boolean) from public, anon;
grant execute on function public.student_request_makeup(uuid, text, text, text, boolean) to authenticated;

commit;
