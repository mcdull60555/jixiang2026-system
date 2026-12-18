-- 補考成績登記後，在補考名單保留 5 天，期間可以修改
begin;

alter table public.exam_makeup_requests add column if not exists scored_at timestamptz;

create or replace function public.teacher_set_makeup(p_sheet uuid, p_subject text, p_unit text, p_type text, p_student text, p_score numeric)
returns void language plpgsql security invoker set search_path to '' as $$
declare v_test uuid; v_top numeric; v_old numeric; v_at timestamptz; v_reg boolean;
begin
  if not (select private.is_teacher()) then raise exception 'only teachers' using errcode = '42501'; end if;
  select s.top_score into v_top from public.exam_sheets s where s.id = p_sheet and s.class_id = (select private.my_class_id());
  if not found then raise exception 'sheet not found' using errcode = '22023'; end if;
  if p_score is null or p_score < 0 or p_score > v_top then raise exception 'score out of range' using errcode = '22023'; end if;
  select true, r.scored_at into v_reg, v_at from public.exam_makeup_requests r
   where r.sheet_id = p_sheet and r.student_id = p_student and r.subject = p_subject and r.unit = p_unit and r.type = p_type;
  if v_reg is null then raise exception 'not registered' using errcode = '22023'; end if;
  select t.id into v_test from public.exam_tests t where t.sheet_id = p_sheet and t.subject = p_subject and t.unit = p_unit and t.type = p_type;
  if v_test is null then raise exception 'test not found' using errcode = '22023'; end if;
  select x.makeup into v_old from public.exam_scores x where x.test_id = v_test and x.student_id = p_student;
  -- 已有補考成績：只有在這個工具登記後 5 天內可以修改
  if v_old is not null and (v_at is null or v_at < now() - interval '5 days') then raise exception 'makeup locked' using errcode = '22023'; end if;
  insert into public.exam_scores (test_id, student_id, makeup) values (v_test, p_student, p_score)
  on conflict (test_id, student_id) do update set makeup = excluded.makeup, updated_at = now();
  update public.exam_makeup_requests r set scored_at = case when v_old is null then now() else r.scored_at end
   where r.sheet_id = p_sheet and r.student_id = p_student and r.subject = p_subject and r.unit = p_unit and r.type = p_type;
end $$;
revoke all on function public.teacher_set_makeup(uuid, text, text, text, text, numeric) from public, anon;
grant execute on function public.teacher_set_makeup(uuid, text, text, text, text, numeric) to authenticated;

commit;
