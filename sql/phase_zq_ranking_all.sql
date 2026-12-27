-- 打王排行列出所有出過手的人（全 MISS、傷害 0 也列）；寶箱仍只給前三名且傷害大於 0
do $mig$
declare d text;
  edits text[][] := array[
    ['private.game_ranking(text,date)', 'a.dmg > 0', 'a.used > 0'],
    ['private.game_rank_info(text,text)', 'r.rank_no <= 3', 'r.rank_no <= 3 and r.dmg > 0'],
    ['public.game_boss_overview()', 'private.game_rank_shards(r.rank_no)', 'case when r.dmg > 0 then private.game_rank_shards(r.rank_no) else 0 end']];
begin
  for i in 1 .. array_length(edits, 1) loop
    d := pg_get_functiondef(edits[i][1]::regprocedure);
    if position(edits[i][2] in d) = 0 then raise exception 'pattern not found: % %', edits[i][1], edits[i][2]; end if;
    execute replace(d, edits[i][2], edits[i][3]);
  end loop;
end $mig$;
