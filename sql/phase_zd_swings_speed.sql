-- 加速：game_swings 的中間結果改成 materialized，避免逐列重算（計算結果不變）
do $$ begin
  execute regexp_replace(pg_get_functiondef('private.game_swings(text,date,date)'::regprocedure), '\m(t|rate|lv|hit) as \(', '\1 as materialized (', 'g');
end $$;
