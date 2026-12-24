-- 每週任務改成週二早上 5 點換新：週一仍顯示上週任務（任務仍算週一～週日派發，領取期限不變）
do $m$
declare d text; a text := 'wk as (select today - (extract(isodow from today)::int - 1) - 7 * n as w';
begin
  select pg_get_functiondef('private.game_quests'::regproc) into d;
  if position(a in d) = 0 then raise exception 'pattern missing'; end if;
  execute replace(d, a, 'wk as (select (today - 1) - (extract(isodow from today - 1)::int - 1) - 7 * n as w');
end $m$;
