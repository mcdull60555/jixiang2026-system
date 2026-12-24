-- 沒寫就送出（待審核被老師按「未完成」）扣 5 P，最多扣到 0；沒重新送出就改回已完成／待訂正＝誤按，退還
create table if not exists public.game_penalties (
  task_id text not null, submitted_at timestamptz not null, student_id text not null,
  title text not null default '', coins int not null, at timestamptz not null default now(),
  primary key (task_id, submitted_at));
alter table public.game_penalties enable row level security;
revoke all on public.game_penalties from anon, authenticated;

create or replace function private.game_penalty() returns trigger language plpgsql security definer set search_path to '' as
$$
begin
  begin
    if new.teacher_status = '未完成' and old.pending_review and not new.pending_review and new.submitted_at is not null then
      perform pg_advisory_xact_lock(hashtext('game_wallet' || new.student_id));
      insert into public.game_penalties (task_id, submitted_at, student_id, title, coins)
      values (new.id, new.submitted_at, new.student_id, new.subject || ' ' || new.title,
              least(5, greatest(coalesce(private.game_coins(new.student_id), 0), 0)))
      on conflict do nothing;
    elsif new.teacher_status in ('已完成', '待訂正') and new.teacher_status is distinct from old.teacher_status and not old.pending_review then
      delete from public.game_penalties where task_id = new.id and submitted_at = new.submitted_at;
    end if;
  exception when others then
    raise warning 'game_penalty: %', sqlerrm;
  end;
  return new;
end $$;
drop trigger if exists game_penalty on public.tasks;
create trigger game_penalty after update on public.tasks for each row execute function private.game_penalty();

do $mig$
declare f record; d text;
  edits text[][] := array[
    ['private.game_coins(text)', '+ coalesce((select sum(coins) from public.game_quest_claims where student_id = p_sid), 0))',
     '+ coalesce((select sum(coins) from public.game_quest_claims where student_id = p_sid), 0)
    - coalesce((select sum(coins) from public.game_penalties where student_id = p_sid), 0))'],
    ['public.game_state(text,text)', '''spent'', coalesce(', '''penalties'', coalesce((select jsonb_agg(jsonb_build_object(''title'', p.title, ''coins'', p.coins, ''date'', private.game_day(p.at)) order by p.at desc)
        from public.game_penalties p where p.student_id = p_student_id and p.coins > 0 and p.at > now() - interval ''7 days''), ''[]''),
    ''spent'', coalesce(']];
begin
  for i in 1 .. array_length(edits, 1) loop
    d := pg_get_functiondef(edits[i][1]::regprocedure);
    if position(edits[i][2] in d) = 0 then raise exception 'pattern not found: %', edits[i][1]; end if;
    execute replace(d, edits[i][2], edits[i][3]);
  end loop;
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname in ('public', 'private') and p.proname in ('backup_data', 'take_snapshot') loop
    d := pg_get_functiondef(f.oid);
    if position('''game_boss_weeks'', coalesce(' in d) = 0 then raise exception 'backup pattern not found'; end if;
    execute replace(d, '''game_boss_weeks'', coalesce(',
      '''game_penalties'', coalesce((select jsonb_agg(to_jsonb(x)) from public.game_penalties x), ''[]''),
      ''game_boss_weeks'', coalesce(');
  end loop;
end $mig$;
