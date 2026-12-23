-- 學生登出時立刻標示為離線（老師端不用等 90 秒）
create or replace function public.student_offline()
returns void language plpgsql security definer set search_path = '' as $$
declare v_sid text := (select private.my_student_id());
begin
  if v_sid is null then return; end if;
  update private.student_presence set last_seen = now() - interval '10 minutes' where student_id = v_sid;
end $$;
revoke all on function public.student_offline() from public, anon;
grant execute on function public.student_offline() to authenticated;
