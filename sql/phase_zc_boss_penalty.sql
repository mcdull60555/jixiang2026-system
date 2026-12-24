-- 正式資料庫已套用：migration game_boss_hp_penalty_and_hidden_growth（接在 phase_zb、phase_za 之後執行）
alter table public.game_hidden_fights add column if not exists kills int not null default 0;
do $mig$
begin
  -- 週王：上週全班完成率（週二前）低於 80%，血量 × 80%/完成率，最多 1.5 倍
  execute replace(pg_get_functiondef('private.game_boss_hp_calc(text,date)'::regprocedure), '% 11) + 11) % 11)) from per',
    '% 11) + 11) % 11))
    * (select greatest(1, least(1.5, 0.8 / greatest(coalesce((count(*) filter (where g.done and private.game_day(g.done_at) <= w + 1))::numeric / nullif(count(*), 0), 0.8), 0.01)))
         from public.game_tasks g where g.class_id = p_class and g.date between w - 7 and w - 1)
  from per');
  -- 隱藏王：新的一場血量 = 2000 + 200 × 這位學生累計打倒次數
  execute replace(replace(pg_get_functiondef('public.game_hidden_start(text,text)'::regprocedure),
    'insert into public.game_hidden_fights (student_id, monster) values (v_sid, v_boss)',
    'insert into public.game_hidden_fights (student_id, monster, hp) values (v_sid, v_boss,
      2000 + 200 * coalesce((select sum(k.kills) from public.game_hidden_fights k where k.student_id = v_sid), 0))'),
    'do update set dmg = 0, hp = 2000, created_at = now()', 'do update set dmg = 0, hp = excluded.hp, created_at = now()');
  execute replace(pg_get_functiondef('public.game_hidden_attack(text)'::regprocedure),
    'set dmg = f.dmg, drops', 'set dmg = f.dmg, kills = kills + case when f.dmg >= f.hp then 1 else 0 end, drops');
end $mig$;
