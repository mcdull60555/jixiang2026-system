-- 隱藏王改成按一下全部打完（打到王倒下、自己血歸零或次數用完）。正式資料庫已套用：migration game_hidden_attack_all
create or replace function public.game_hidden_attack(p_class text)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_sid text := (select private.my_student_id()); r public.game_hidden_runs; f public.game_hidden_fights;
        hit jsonb; v_back int; v_hits jsonb := '[]';
begin
  if v_sid is null then raise exception 'only students' using errcode = '42501'; end if;
  perform public.game_state(v_sid, p_class);
  perform pg_advisory_xact_lock(hashtext('game_hidden' || v_sid));
  select * into r from public.game_hidden_runs where student_id = v_sid and not ended;
  if r.student_id is null then raise exception '目前沒有進行中的挑戰'; end if;
  select * into f from public.game_hidden_fights where student_id = v_sid and monster = r.monster;
  while r.used < jsonb_array_length(r.swings) and r.my_hp > 0 and f.dmg < f.hp loop
    hit := r.swings -> r.used;
    f.dmg := f.dmg + (hit->>'n')::int;
    -- 回擊：35%，每次 15～30；最後一擊打倒就不回擊
    v_back := 0;
    if f.dmg < f.hp and random() < 0.35 then v_back := 15 + floor(random() * 16)::int; end if;
    r.used := r.used + 1;
    r.my_hp := greatest(r.my_hp - v_back, 0);
    v_hits := v_hits || jsonb_build_array(hit || jsonb_build_object('back', v_back));
  end loop;
  update public.game_hidden_fights
     set dmg = f.dmg, drops = drops + case when f.dmg >= f.hp then 1 + floor(random() * 3)::int else 0 end
   where student_id = v_sid and monster = r.monster;
  update public.game_hidden_runs set used = r.used, my_hp = r.my_hp, ended = true
   where student_id = v_sid and badge = r.badge;
  return public.game_state(v_sid, p_class) || jsonb_build_object('lastHits', v_hits);
end $function$;
