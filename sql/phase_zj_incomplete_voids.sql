-- 老師改標「未完成」＝那次送出不算（今日事今日畢以重新送出的時間為準）；「待訂正」仍可隔天補
do $mig$
declare d text := pg_get_functiondef('private.game_stamp()'::regprocedure);
begin
  if position('return new;' in d) = 0 then raise exception 'pattern not found'; end if;
  execute replace(d, 'return new;', '-- 老師改標「未完成」：那次送出不算，之後以重新送出的時間為準
  if t.teacher_status = ''未完成'' and t.reviewed_at is not null and (t.submitted_at is null or t.submitted_at <= t.reviewed_at) then
    new.first_submit := null; new.sub_at := null; new.returned_at := null;
  end if;
  return new;');
end $mig$;

update public.game_tasks g set first_submit = null from public.tasks t
 where t.id = g.task_id and t.teacher_status = '未完成' and t.reviewed_at is not null
   and (t.submitted_at is null or t.submitted_at <= t.reviewed_at);
