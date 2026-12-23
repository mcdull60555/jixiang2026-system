-- 學生端「新成績」紅點：「看過了沒」記在資料庫（登入帳號），不是記在瀏覽器，換裝置不會重複出現
create table if not exists public.exam_seen (
  student_id text primary key,
  seen_at timestamptz not null default 'epoch'
);
alter table public.exam_seen enable row level security;
revoke all on public.exam_seen from anon, authenticated;   -- 不開放直接讀寫，只能透過下面兩個函式

create or replace function public.get_my_exam_seen()
returns timestamptz language plpgsql stable security definer set search_path to '' as $$
declare v_sid text := (select private.my_student_id()); v timestamptz;
begin
  if v_sid is null then raise exception 'students only' using errcode = '42501'; end if;
  select seen_at into v from public.exam_seen where student_id = v_sid;
  return coalesce(v, 'epoch'::timestamptz);
end $$;

create or replace function public.mark_my_exam_seen(p_upto timestamptz)
returns timestamptz language plpgsql security definer set search_path to '' as $$
declare v_sid text := (select private.my_student_id()); v timestamptz;
begin
  if v_sid is null then raise exception 'students only' using errcode = '42501'; end if;
  insert into public.exam_seen (student_id, seen_at) values (v_sid, least(p_upto, now()))
  on conflict (student_id) do update set seen_at = greatest(public.exam_seen.seen_at, excluded.seen_at)
  returning seen_at into v;
  return v;
end $$;
revoke all on function public.get_my_exam_seen() from public, anon;
revoke all on function public.mark_my_exam_seen(timestamptz) from public, anon;
grant execute on function public.get_my_exam_seen() to authenticated;
grant execute on function public.mark_my_exam_seen(timestamptz) to authenticated;
