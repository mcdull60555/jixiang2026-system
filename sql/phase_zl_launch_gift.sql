-- 開服禮寶箱：建立角色時送一次，隨機 1～2 片碎片 + 5 或 10 討伐幣
-- 放在 game_claims（碎片才能拿去解鎖圖鑑），gift_coins 不是 null 的就是開服禮：不算累積寶箱、碎片不另外換幣
alter table public.game_claims add column if not exists gift_coins integer;
create unique index if not exists game_claims_one_gift on public.game_claims (student_id) where gift_coins is not null;

create or replace function private.game_launch_gift() returns trigger
language plpgsql security definer set search_path to '' as $$
declare v_cls text;
begin
  select class_id into v_cls from public.class_students where student_id = new.student_id order by class_id limit 1;
  if v_cls is not null then
    -- 日期固定用開服日 12/24（週四），不會和任何一週的週一寶箱撞到
    insert into public.game_claims (student_id, class_id, week_start, mult, win, shards, gift_coins)
    values (new.student_id, v_cls, date '2026-12-24', 1, false,
            1 + floor(random() * 2)::int, 5 * (1 + floor(random() * 2)::int))
    on conflict do nothing;
  end if;
  return new;
end $$;
revoke all on function private.game_launch_gift() from public, anon, authenticated;

drop trigger if exists game_launch_gift on public.game_hero;
create trigger game_launch_gift after insert on public.game_hero for each row execute function private.game_launch_gift();

do $mig$
declare
  -- 函式名稱、要換掉的字串、換成什麼
  r record; d text;
begin
  for r in select * from (values
    ('private.game_coins', 'select (10 * coalesce(sum(shards), 0) + 5 * coalesce(sum(bonus), 0)',
       'select (10 * coalesce(sum(shards) filter (where gift_coins is null), 0) + 5 * coalesce(sum(bonus), 0) + coalesce(sum(gift_coins), 0)'),
    ('private.game_coins', 'count(*) >= 3', 'count(*) filter (where gift_coins is null) >= 3'),
    ('private.game_coins', 'count(*) >= 6', 'count(*) filter (where gift_coins is null) >= 6'),
    ('private.game_coins', 'count(*) >= 10', 'count(*) filter (where gift_coins is null) >= 10'),
    ('private.game_state_for', '''trophies'', (select count(*) from public.game_claims where student_id = p_sid)',
       '''trophies'', (select count(*) from public.game_claims where student_id = p_sid and gift_coins is null)'),
    ('private.game_badge_sync', 'into v_chests from public.game_claims where student_id = p_sid;',
       'into v_chests from public.game_claims where student_id = p_sid and gift_coins is null;'),
    ('public.game_state', '''ranks'', private.game_rank_info(p_student_id, p_class),',
       '''ranks'', private.game_rank_info(p_student_id, p_class),
    ''gift'', (select jsonb_build_object(''shards'', shards, ''coins'', gift_coins) from public.game_claims
        where student_id = p_student_id and gift_coins is not null and claimed_at > now() - interval ''7 days''),')
  ) v(fn, a, b) loop
    select pg_get_functiondef(r.fn::regproc) into d;
    if position(r.a in d) = 0 then raise exception 'not found in %: %', r.fn, r.a; end if;
    execute replace(d, r.a, r.b);
  end loop;
end $mig$;
