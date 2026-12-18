-- 基翔學習通：平時考成績（草稿，尚未套用到任何 Supabase 專案）
-- 「grades」在本系統是年級表，所以成績相關一律用 exam_ 開頭。
begin;

create table public.exam_sheets (
  id         uuid primary key default gen_random_uuid(),
  class_id   text not null references public.classes(id) on delete cascade,
  grade      text not null references public.grades(name) on update cascade,
  start_date date not null,
  end_date   date not null check (end_date >= start_date),
  top_score  int  not null default 95,
  pass_score int  not null default 90,
  comment    text not null default '' check (length(comment) <= 2000),
  published  boolean not null default false,
  created_at timestamptz not null default now(),
  unique (class_id, grade, start_date, end_date)
);

create table public.exam_tests (
  id         uuid primary key default gen_random_uuid(),
  sheet_id   uuid not null references public.exam_sheets(id) on delete cascade,
  subject    text not null check (length(btrim(subject)) between 1 and 20),
  unit       text not null check (length(btrim(unit)) between 1 and 40),
  type       text not null default '測驗' check (length(type) between 1 and 20),
  created_at timestamptz not null default now(),
  unique (sheet_id, subject, unit, type)
);

create table public.exam_scores (
  test_id    uuid not null references public.exam_tests(id) on delete cascade,
  student_id text not null references public.students(id) on delete cascade,
  score      numeric(5,2) check (score between 0 and 200),
  mark       text check (mark in ('缺','X')),      -- 缺＝缺考，X＝不計
  makeup     numeric(5,2) check (makeup between 0 and 200),
  updated_at timestamptz not null default now(),
  primary key (test_id, student_id),
  check (score is null or mark is null)
);
create index exam_scores_student_idx on public.exam_scores(student_id);

alter table public.exam_sheets enable row level security;
alter table public.exam_tests  enable row level security;
alter table public.exam_scores enable row level security;
revoke all on public.exam_sheets, public.exam_tests, public.exam_scores from anon;
grant select, insert, update, delete on public.exam_sheets, public.exam_tests, public.exam_scores to authenticated;

-- 老師只能讀寫自己目前班級；學生對三張表完全沒有政策（一律讀不到），只能走下面的函式
create policy exam_sheets_teacher on public.exam_sheets for all to authenticated
  using      ((select private.is_teacher()) and class_id = (select private.my_class_id()))
  with check ((select private.is_teacher()) and class_id = (select private.my_class_id()));

create policy exam_tests_teacher on public.exam_tests for all to authenticated
  using      (exists (select 1 from public.exam_sheets s where s.id = sheet_id))
  with check (exists (select 1 from public.exam_sheets s where s.id = sheet_id));

create policy exam_scores_teacher on public.exam_scores for all to authenticated
  using      (exists (select 1 from public.exam_tests t where t.id = test_id))
  with check (exists (select 1 from public.exam_tests t
                        join public.exam_sheets s on s.id = t.sheet_id
                        join public.class_students cs on cs.class_id = s.class_id
                       where t.id = test_id and cs.student_id = exam_scores.student_id));

-- 學生／家長：只回傳自己的成績。全班平均要至少 5 人有分數才給，避免人少時反推別人的分數。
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

-- 學生／家長：只能讀自己的、已發布的成績
create or replace function public.get_my_exam_report()
returns jsonb language sql stable security definer set search_path to '' as $$
  select private.exam_report((select private.my_student_id()), false)
$$;
revoke all on function public.get_my_exam_report() from public, anon;
grant execute on function public.get_my_exam_report() to authenticated;

-- 老師：預覽本班某位學生看到的成績（含未發布）
create or replace function public.teacher_get_student_exam(p_student text)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not (select private.is_teacher()) or not exists (
       select 1 from public.class_students cs where cs.student_id = p_student and cs.class_id = (select private.my_class_id())) then
    raise exception 'not your student' using errcode = '42501';
  end if;
  return private.exam_report(p_student, true);
end $$;
revoke all on function public.teacher_get_student_exam(text) from public, anon;
grant execute on function public.teacher_get_student_exam(text) to authenticated;

-- 老師匯入診斷簿 CSV：同班、同年級、同期間會整份換新分數，評語與發布狀態保留
create or replace function public.teacher_import_exam(p_grade text, p_start date, p_end date, p_tests jsonb)
returns uuid language plpgsql security invoker set search_path to '' as $$
declare v_sheet uuid; v_test uuid; t jsonb;
begin
  if not (select private.is_teacher()) then raise exception 'only teachers can import' using errcode = '42501'; end if;
  if p_tests is null or jsonb_typeof(p_tests) <> 'array' or jsonb_array_length(p_tests) not between 1 and 200 then
    raise exception 'tests must contain 1 to 200 items' using errcode = '22023';
  end if;
  insert into public.exam_sheets (class_id, grade, start_date, end_date)
  values ((select private.my_class_id()), p_grade, p_start, p_end)
  on conflict (class_id, grade, start_date, end_date) do update set grade = excluded.grade
  returning id into v_sheet;
  delete from public.exam_tests where sheet_id = v_sheet;
  for t in select * from jsonb_array_elements(p_tests) loop
    insert into public.exam_tests (sheet_id, subject, unit, type)
    values (v_sheet, t->>'subject', t->>'unit', t->>'type') returning id into v_test;
    insert into public.exam_scores (test_id, student_id, score, mark, makeup)
    select v_test, x.student_id, x.score, x.mark, x.makeup
      from jsonb_to_recordset(t->'scores') as x(student_id text, score numeric, mark text, makeup numeric);
  end loop;
  return v_sheet;
end $$;
revoke all on function public.teacher_import_exam(text, date, date, jsonb) from public, anon;
grant execute on function public.teacher_import_exam(text, date, date, jsonb) to authenticated;

commit;
