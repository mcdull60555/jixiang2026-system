-- 週末打王排行：前三名多一個加碼寶箱（第1名5片、第2名3片、第3名2片，每片再加10P；不算進累積寶箱數）
alter table public.game_attacks add column if not exists dmg numeric not null default 0;
alter table public.game_claims add column if not exists rank_no int, add column if not exists bonus int not null default 0;

create or replace function private.game_rank_shards(r bigint) returns int language sql immutable set search_path to '' as
$$ select case r when 1 then 5 when 2 then 3 when 3 then 2 else 0 end $$;

create or replace function private.game_ranking(p_class text, w date)
returns table(student_id text, dmg numeric, rank_no bigint) language sql stable set search_path to '' as
$$ select a.student_id, a.dmg, row_number() over (order by a.dmg desc, a.student_id)
     from public.game_attacks a where a.class_id = p_class and a.week_start = w and a.dmg > 0 $$;

-- 本週與上週的名次；週末結束後的週一、二，領過原本寶箱的前三名可以領加碼
create or replace function private.game_rank_info(p_sid text, p_class text) returns jsonb language sql stable set search_path to '' as
$$ with d as (select private.game_day(now()) as today),
        wk as (select today - (extract(isodow from today)::int - 1) - 7 * n as w, today from d, generate_series(0, 1) n)
   select coalesce(jsonb_agg(jsonb_build_object('weekStart', wk.w, 'rank', r.rank_no, 'shards', private.game_rank_shards(r.rank_no),
            'final', wk.today >= wk.w + 7, 'claimed', coalesce(c.bonus, 0) > 0,
            'canClaim', wk.today between wk.w + 7 and wk.w + 8 and c.student_id is not null and c.bonus = 0)), '[]')
     from wk cross join lateral private.game_ranking(p_class, wk.w) r
     left join public.game_claims c on c.student_id = p_sid and c.class_id = p_class and c.week_start = wk.w
    where r.student_id = p_sid and r.rank_no <= 3 $$;

create or replace function public.game_rank_claim(p_class text, p_week date) returns jsonb
language plpgsql security definer set search_path to '' as
$$
declare v_sid text := (select private.my_student_id()); v_state jsonb; v_r jsonb;
begin
  if v_sid is null then raise exception 'only students can claim' using errcode = '42501'; end if;
  v_state := public.game_state(v_sid, p_class);
  if jsonb_array_length(v_state->'overdue') > 0 then raise exception '寶箱鎖住了：先把拖欠的項目補完'; end if;
  select x into v_r from jsonb_array_elements(v_state->'ranks') x
   where (x->>'weekStart')::date = p_week and (x->>'canClaim')::boolean;
  if v_r is null then raise exception '目前還不能領取'; end if;
  update public.game_claims set rank_no = (v_r->>'rank')::int, bonus = (v_r->>'shards')::int
   where student_id = v_sid and class_id = p_class and week_start = p_week and bonus = 0;
  return public.game_state(v_sid, p_class);
end $$;
revoke all on function public.game_rank_claim(text, date) from public, anon;
grant execute on function public.game_rank_claim(text, date) to authenticated;

-- 改既有函式（找不到要改的地方就整個中止）
do $mig$
declare
  d text; a text; b text;
  edits text[][] := array[
    ['public.game_attack(text,date)', 'return public.game_state(v_sid, p_class);',
     'update public.game_attacks set dmg = (select coalesce(sum(s.p), 0) from (select x.p from private.game_swings(p_class, p_week, v_today) x where x.student_id = v_sid order by x.done_at, x.task_id, x.k limit v_total) s)
   where student_id = v_sid and class_id = p_class and week_start = p_week;
  return public.game_state(v_sid, p_class);'],
    ['public.game_state(text,text)', '''shards'', c.shards,', '''shards'', c.shards + c.bonus,'],
    ['public.game_state(text,text)', '''spent'', coalesce(', '''ranks'', private.game_rank_info(p_student_id, p_class),
    ''spent'', coalesce('],
    ['private.game_bucket(text,date)', '0) as sh', '0) + g.bonus as sh'],
    ['private.game_coins(text)', 'sum(shards)', 'sum(coalesce(shards, 0) + bonus)'],
    ['public.game_boss_overview()', '''people'', coalesce(b.people, 0),', '''people'', coalesce(b.people, 0), ''final'', v_today >= w + 7,
      ''ranking'', coalesce((select jsonb_agg(jsonb_build_object(''rank'', r.rank_no, ''name'', s.name, ''dmg'', round(r.dmg * 10),
            ''shards'', private.game_rank_shards(r.rank_no), ''claimed'', coalesce(c.bonus, 0) > 0) order by r.rank_no)
          from private.game_ranking(v_cls, w) r join public.students s on s.id = r.student_id
          left join public.game_claims c on c.student_id = r.student_id and c.class_id = v_cls and c.week_start = w), ''[]''),']
  ];
begin
  for i in 1 .. array_length(edits, 1) loop
    d := pg_get_functiondef(edits[i][1]::regprocedure);
    if position(edits[i][2] in d) = 0 then raise exception 'pattern not found: % %', edits[i][1], edits[i][2]; end if;
    execute replace(d, edits[i][2], edits[i][3]);
  end loop;
end $mig$;
