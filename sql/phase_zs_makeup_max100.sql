-- 補考成績上限改為 100（原本誤用 top_score＝優異標準 95 當上限）
create or replace function public.teacher_set_makeup(p_sheet uuid, p_subject text, p_unit text, p_type text, p_student text, p_score numeric, p_kind text default 'makeup')
returns void language plpgsql security invoker set search_path to '' as $$
declare v_test uuid; v_cur numeric; v_at timestamptz; v_reg boolean;
begin
  if not (select private.is_teacher()) then raise exception 'only teachers' using errcode = '42501'; end if;
  if p_kind not in ('absent', 'makeup') then raise exception 'bad kind' using errcode = '22023'; end if;
  perform 1 from public.exam_sheets s where s.id = p_sheet and s.class_id = (select private.my_class_id());
  if not found then raise exception 'sheet not found' using errcode = '22023'; end if;
  if p_score is null or p_score < 0 or p_score > 100 then raise exception 'score out of range' using errcode = '22023'; end if;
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
