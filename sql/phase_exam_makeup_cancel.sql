-- 取消補考成績：5 天內可把輸入撤回（回到未輸入；缺考階段會還原成「缺考」），登記本身保留
create or replace function public.teacher_clear_makeup(p_sheet uuid, p_subject text, p_unit text, p_type text, p_student text, p_kind text default 'makeup')
returns void language plpgsql security invoker set search_path to '' as $$
declare v_test uuid; v_cur numeric; v_at timestamptz; v_reg boolean;
begin
  if not (select private.is_teacher()) then raise exception 'only teachers' using errcode = '42501'; end if;
  if p_kind not in ('absent', 'makeup') then raise exception 'bad kind' using errcode = '22023'; end if;
  perform 1 from public.exam_sheets s where s.id = p_sheet and s.class_id = (select private.my_class_id());
  if not found then raise exception 'sheet not found' using errcode = '22023'; end if;
  select true, r.scored_at into v_reg, v_at from public.exam_makeup_requests r
   where r.sheet_id = p_sheet and r.student_id = p_student and r.subject = p_subject and r.unit = p_unit and r.type = p_type and r.kind = p_kind;
  if v_reg is null then raise exception 'not registered' using errcode = '22023'; end if;
  select t.id into v_test from public.exam_tests t where t.sheet_id = p_sheet and t.subject = p_subject and t.unit = p_unit and t.type = p_type;
  if v_test is null then raise exception 'test not found' using errcode = '22023'; end if;
  if v_at is null or v_at < now() - interval '5 days' then raise exception 'locked' using errcode = '22023'; end if;
  if p_kind = 'absent' then
    -- 缺考成績已經又登記了補考：先取消補考
    if exists (select 1 from public.exam_makeup_requests r where r.sheet_id = p_sheet and r.student_id = p_student and r.subject = p_subject and r.unit = p_unit and r.type = p_type and r.kind = 'makeup') then
      raise exception 'has makeup' using errcode = '22023';
    end if;
    update public.exam_scores x set score = null, mark = '缺', makeup = null, updated_at = now() where x.test_id = v_test and x.student_id = p_student;
  else
    update public.exam_scores x set makeup = null, updated_at = now() where x.test_id = v_test and x.student_id = p_student;
  end if;
  update public.exam_makeup_requests r set scored_at = null
   where r.sheet_id = p_sheet and r.student_id = p_student and r.subject = p_subject and r.unit = p_unit and r.type = p_type and r.kind = p_kind;
end $$;
revoke all on function public.teacher_clear_makeup(uuid, text, text, text, text, text) from public, anon;
grant execute on function public.teacher_clear_makeup(uuid, text, text, text, text, text) to authenticated;
