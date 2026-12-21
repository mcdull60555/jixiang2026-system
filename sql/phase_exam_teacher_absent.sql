-- 老師代學生登記（或取消）缺考補考：只限缺考的格子；登記後就出現在補考名單，由老師輸入成績
create or replace function public.teacher_register_absent(p_sheet uuid, p_subject text, p_unit text, p_type text, p_student text, p_cancel boolean default false)
returns boolean language plpgsql security invoker set search_path to '' as $$
declare v_test uuid; v_mark text; v_score numeric; v_has boolean; v_others boolean; v_class text;
begin
  if not (select private.is_teacher()) then raise exception 'only teachers' using errcode = '42501'; end if;
  select s.class_id into v_class from public.exam_sheets s where s.id = p_sheet and s.class_id = (select private.my_class_id());
  if not found then raise exception 'sheet not found' using errcode = '22023'; end if;
  perform 1 from public.class_students cs where cs.class_id = v_class and cs.student_id = p_student;
  if not found then raise exception 'student not in class' using errcode = '22023'; end if;
  select t.id into v_test from public.exam_tests t where t.sheet_id = p_sheet and t.subject = p_subject and t.unit = p_unit and t.type = p_type;
  if v_test is null then raise exception 'test not found' using errcode = '22023'; end if;
  if p_cancel then
    delete from public.exam_makeup_requests
     where sheet_id = p_sheet and student_id = p_student and subject = p_subject and unit = p_unit and type = p_type
       and kind = 'absent' and scored_at is null;
    return false;
  end if;
  select true, x.mark, x.score into v_has, v_mark, v_score from public.exam_scores x where x.test_id = v_test and x.student_id = p_student;
  select exists (select 1 from public.exam_scores y where y.test_id = v_test and y.score is not null) into v_others;
  if coalesce(v_mark = 'X', false) or v_score is not null or not (coalesce(v_mark = '缺', false) or (v_mark is null and v_others)) then
    raise exception 'not absent' using errcode = '22023';
  end if;
  insert into public.exam_makeup_requests (sheet_id, student_id, subject, unit, type, kind)
  values (p_sheet, p_student, p_subject, p_unit, p_type, 'absent') on conflict do nothing;
  return true;
end $$;
revoke all on function public.teacher_register_absent(uuid, text, text, text, text, boolean) from public, anon;
grant execute on function public.teacher_register_absent(uuid, text, text, text, text, boolean) to authenticated;
