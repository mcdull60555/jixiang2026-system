-- 補考成績登記：老師在學習通「補考名單」直接填補考成績（只一次），不動原成績
begin;

create or replace function public.teacher_set_makeup(p_sheet uuid, p_subject text, p_unit text, p_type text, p_student text, p_score numeric)
returns void language plpgsql security invoker set search_path to '' as $$
declare v_test uuid; v_top numeric; v_old numeric;
begin
  if not (select private.is_teacher()) then raise exception 'only teachers' using errcode = '42501'; end if;
  select s.top_score into v_top from public.exam_sheets s where s.id = p_sheet and s.class_id = (select private.my_class_id());
  if not found then raise exception 'sheet not found' using errcode = '22023'; end if;
  if p_score is null or p_score < 0 or p_score > v_top then raise exception 'score out of range' using errcode = '22023'; end if;
  if not exists (select 1 from public.exam_makeup_requests r where r.sheet_id = p_sheet and r.student_id = p_student
                  and r.subject = p_subject and r.unit = p_unit and r.type = p_type) then
    raise exception 'not registered' using errcode = '22023';
  end if;
  select t.id into v_test from public.exam_tests t where t.sheet_id = p_sheet and t.subject = p_subject and t.unit = p_unit and t.type = p_type;
  if v_test is null then raise exception 'test not found' using errcode = '22023'; end if;
  select x.makeup into v_old from public.exam_scores x where x.test_id = v_test and x.student_id = p_student;
  if v_old is not null then raise exception 'makeup already recorded' using errcode = '22023'; end if;
  insert into public.exam_scores (test_id, student_id, makeup) values (v_test, p_student, p_score)
  on conflict (test_id, student_id) do update set makeup = excluded.makeup, updated_at = now();
end $$;
revoke all on function public.teacher_set_makeup(uuid, text, text, text, text, numeric) from public, anon;
grant execute on function public.teacher_set_makeup(uuid, text, text, text, text, numeric) to authenticated;

-- 補考只有一次：已有補考成績（不論幾分）就不能再登記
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
  if coalesce(v_mark = 'X', false) or v_makeup is not null
     or not (coalesce(v_mark = '缺', false) or (v_mark is null and v_score is null and v_others) or coalesce(v_score < v_pass, false)) then
    raise exception 'no makeup needed' using errcode = '22023';
  end if;
  insert into public.exam_makeup_requests (sheet_id, student_id, subject, unit, type)
  values (p_sheet, v_sid, p_subject, p_unit, p_type) on conflict do nothing;
  return true;
end $$;
revoke all on function public.student_request_makeup(uuid, text, text, text, boolean) from public, anon;
grant execute on function public.student_request_makeup(uuid, text, text, text, boolean) to authenticated;

-- 重新匯入時保留老師在學習通補登的補考成績
create or replace function public.teacher_import_exam(p_grade text, p_start date, p_end date, p_tests jsonb)
returns uuid language plpgsql security invoker set search_path to '' as $$
declare v_sheet uuid; v_test uuid; t jsonb; v_keep jsonb;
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
  return v_sheet;
end $$;
revoke all on function public.teacher_import_exam(text, date, date, jsonb) from public, anon;
grant execute on function public.teacher_import_exam(text, date, date, jsonb) to authenticated;

commit;
