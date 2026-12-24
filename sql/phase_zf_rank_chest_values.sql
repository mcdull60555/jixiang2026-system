-- 排名加碼寶箱改為：第1名 3片15P、第2名 2片10P、第3名 1片5P（加碼碎片每片 5 P）
create or replace function private.game_rank_shards(r bigint) returns int language sql immutable set search_path to '' as
$$ select case r when 1 then 3 when 2 then 2 when 3 then 1 else 0 end $$;

do $mig$
declare d text; a text; b text; f text;
begin
  foreach f in array array['private.game_coins(text)', 'public.game_state(text,text)'] loop
    d := pg_get_functiondef(f::regprocedure);
    if f like '%coins%' then a := '10 * coalesce(sum(coalesce(shards, 0) + bonus), 0)'; b := '10 * coalesce(sum(shards), 0) + 5 * coalesce(sum(bonus), 0)';
    else a := '''shards'', c.shards + c.bonus,'; b := '''shards'', c.shards + c.bonus, ''bonus'', c.bonus,'; end if;
    if position(a in d) = 0 then raise exception 'pattern not found: %', f; end if;
    execute replace(d, a, b);
  end loop;
end $mig$;
