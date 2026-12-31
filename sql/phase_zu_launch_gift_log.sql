-- 禮包紀錄要看得到開服禮寶箱：game_state 多帶一個不限 7 天的 launch（原本的 gift 不動）
do $mig$
declare d text := pg_get_functiondef('public.game_state(text,text)'::regprocedure);
  a text := $a$'quests', private.game_quests(p_student_id),$a$;
begin
  if position('''launch'',' in d) > 0 then return; end if;
  if position(a in d) = 0 then raise exception 'patch target missing'; end if;
  execute replace(d, a, $b$'launch', (select jsonb_build_object('shards', shards, 'coins', gift_coins, 'date', private.game_day(claimed_at)) from public.game_claims
        where student_id = p_student_id and gift_coins is not null),
    $b$ || a);
end $mig$;
