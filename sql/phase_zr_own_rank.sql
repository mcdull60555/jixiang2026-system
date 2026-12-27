-- 學生看得到自己的名次（任何名次）；看不到別人的。加碼寶箱仍只給前三名且傷害大於 0
do $mig$
declare d text;
  edits text[][] := array[
    ['''shards'', private.game_rank_shards(r.rank_no)', '''shards'', case when r.dmg > 0 then private.game_rank_shards(r.rank_no) else 0 end'],
    ['''canClaim'', wk.today', '''canClaim'', r.rank_no <= 3 and r.dmg > 0 and wk.today'],
    ['r.student_id = p_sid and r.rank_no <= 3 and r.dmg > 0', 'r.student_id = p_sid']];
begin
  d := pg_get_functiondef('private.game_rank_info(text,text)'::regprocedure);
  for i in 1 .. array_length(edits, 1) loop
    if position(edits[i][1] in d) = 0 then raise exception 'pattern not found: %', edits[i][1]; end if;
    d := replace(d, edits[i][1], edits[i][2]);
  end loop;
  execute d;
end $mig$;
