-- 週王攻擊改成按一下全部打完（正式資料庫已套用：migration game_attack_all_at_once；接在 phase_y 之後執行）
do $mig$
begin
  execute replace(replace(pg_get_functiondef('public.game_attack(text,date)'::regprocedure),
    'week_start, used) values (v_sid, p_class, p_week, 1)', 'week_start, used) values (v_sid, p_class, p_week, v_total)'),
    'do update set used = a.used + 1 where a.used < v_total', 'do update set used = v_total where a.used < v_total');
  -- 回傳最近 60 下（原本 8 下），動畫才播得完整
  execute replace(pg_get_functiondef('private.game_state_for(text,text,timestamptz)'::regprocedure),
    'q.rn > b.mine_cnt - 8', 'q.rn > b.mine_cnt - 60');
end $mig$;
