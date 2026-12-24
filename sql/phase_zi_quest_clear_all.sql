-- 清空欠帳：本週派發項目全部完成（審核通過）且沒有任何拖欠，週六起可領到下週二
do $mig$
declare d text := pg_get_functiondef('private.game_quests(text,timestamptz)'::regprocedure); i int; j int;
begin
  i := position('select wk.w, wk.n, wk.today, 3, ''clear''' in d);
  j := position('r as (select q.*' in d);
  if i = 0 or j = 0 then raise exception 'pattern not found'; end if;
  d := left(d, i - 1) || 'select wk.w, wk.n, wk.today, 3, ''clear'',
         greatest((select count(*) from g where g.date between wk.w and wk.w + 6), 1)::int,
         (select count(*) from g where g.done and g.date between wk.w and wk.w + 6)::int
    from wk),
' || substr(d, j);
  if position('c.key is null and q.have >= q.need' in d) = 0 then raise exception 'pattern not found 2'; end if;
  d := replace(d, 'c.key is null and q.have >= q.need', 'c.key is null and q.have >= q.need and (q.key <> ''clear'' or (q.today >= q.w + 5 and not (select v from late)))');
  execute d;
end $mig$;
