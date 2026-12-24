-- 週末打王全部改看上週（正式資料庫已套用：migration game_all_based_on_last_week；接在 phase_x 之後執行）：
-- 出手＝上週派發、當週週二前完成的項目；王血量與人數＝上週派發數；寶箱完成率與卡片上的完成數也看上週。
do $mig$
declare d text;
begin
  d := pg_get_functiondef('private.game_swings(text,date,date)'::regprocedure);
  execute replace(d, 'g.date between w and w + 6 and g.date <= v_today),',
    'g.date between w - 7 and w - 1 and g.done and private.game_day(g.done_at) <= w + 1),');
  d := pg_get_functiondef('private.game_boss(text,text,date,date)'::regprocedure);
  execute replace(d, 'date between w and w + 6 and date <= v_today)', 'date between w - 7 and w - 1)');
  d := pg_get_functiondef('private.game_state_for(text,text,timestamptz)'::regprocedure);
  execute replace(replace(d,
    'count(*) filter (where done)::numeric / nullif(count(*), 0), 0) into v_rate',
    'count(*) filter (where done and private.game_day(done_at) <= w + 1)::numeric / nullif(count(*), 0), 0) into v_rate'),
    'and date between w and w + 6;', 'and date between w - 7 and w - 1;');
  d := pg_get_functiondef('public.game_state(text,text)'::regprocedure);
  execute replace(replace(d,
    'and g.done and g.date between c.week_start and c.week_start + 6),',
    'and g.done and private.game_day(g.done_at) <= c.week_start + 1 and g.date between c.week_start - 7 and c.week_start - 1),'),
    'and g.date between c.week_start and c.week_start + 6)) order by',
    'and g.date between c.week_start - 7 and c.week_start - 1)) order by');
  d := pg_get_functiondef('public.game_hidden_start(text,text)'::regprocedure);
  execute replace(d, '本週還沒有攻擊次數，先完成項目再來挑戰', '上週沒有完成的項目，這週沒有攻擊次數');
end $mig$;
