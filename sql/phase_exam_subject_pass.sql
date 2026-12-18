-- 達標標準：數學 85 分，其他科目沿用成績單的達標分（90）
begin;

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
  if p_subject = '數學' then v_pass := 85; end if;   -- 數學 85 分達標，其他科目用成績單的達標分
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

commit;
