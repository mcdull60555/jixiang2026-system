-- 學生成績單：每個測驗多回傳 scoredAt（老師輸入補考／缺考補考成績的時間），學生端用來顯示「有新成績」紅點
create or replace function private.exam_report(p_sid text, p_all boolean)
 returns jsonb language sql stable security definer set search_path to ''
as $function$
with me as (select p_sid as sid),
sheets as (
  select s.* from public.exam_sheets s, me
   where (s.published or p_all)
     and exists (select 1 from public.class_students cs where cs.class_id = s.class_id and cs.student_id = me.sid)
     and exists (select 1 from public.exam_scores x join public.exam_tests t on t.id = x.test_id
                  where t.sheet_id = s.id and x.student_id = me.sid)
),
tstat as (
  select t.id, t.sheet_id, t.subject, t.unit, t.type, t.created_at, t.test_date,
         count(x.score) as n, avg(x.score) as avg
    from public.exam_tests t
    join sheets s on s.id = t.sheet_id
    left join public.exam_scores x on x.test_id = t.id
   group by t.id
),
roster as (
  select distinct t.sheet_id, x.student_id
    from public.exam_scores x join tstat t on t.id = x.test_id
),
cell as (
  select r.sheet_id, r.student_id, t.id as test_id, x.score, x.makeup,
         case when x.mark is not null then x.mark
              when x.score is null and t.n > 0 then '缺' end as mark
    from roster r
    join tstat t on t.sheet_id = r.sheet_id
    left join public.exam_scores x on x.test_id = t.id and x.student_id = r.student_id
),
stu as (
  select sheet_id, student_id, avg(score) as avg,
         count(*) filter (where mark = '缺') as absent
    from cell group by sheet_id, student_id
),
cls as (
  select sheet_id, count(avg) as n, avg(avg) as a from stu group by sheet_id
),
ranked as (
  select sheet_id, student_id,
         rank() over (partition by sheet_id order by round(avg, 6) desc) as rk
    from stu where absent = 0 and avg is not null
)
select coalesce(jsonb_agg(jsonb_build_object(
         'id', s.id, 'grade', s.grade, 'start', s.start_date, 'end', s.end_date,
         'published', s.published, 'top', s.top_score, 'pass', s.pass_score, 'comment', s.comment,
         'avg', round(st.avg, 2),
         'classAvgAll', case when cl.n >= 5 then round(cl.a, 1) end,
         'rank', case when r.rk <= 3 then r.rk end,
         'tests', (select coalesce(jsonb_agg(jsonb_build_object(
                      'subject', t.subject, 'unit', t.unit, 'type', t.type, 'date', t.test_date,
                      'score', c.score, 'mark', c.mark, 'makeup', c.makeup,
                      'requested', exists (select 1 from public.exam_makeup_requests q
                                            where q.sheet_id = s.id and q.student_id = st.student_id
                                              and q.subject = t.subject and q.unit = t.unit and q.type = t.type
                                              and q.kind = case when c.mark = '缺' then 'absent' else 'makeup' end),
                      'scoredAt', (select max(q.scored_at) from public.exam_makeup_requests q
                                    where q.sheet_id = s.id and q.student_id = st.student_id
                                      and q.subject = t.subject and q.unit = t.unit and q.type = t.type),
                      'classAvg', case when t.n >= 5 then round(t.avg, 1) end)
                      order by t.test_date nulls last, t.subject, t.created_at), '[]'::jsonb)
                    from tstat t
                    join cell c on c.test_id = t.id and c.student_id = st.student_id
                   where t.sheet_id = s.id))
       order by s.end_date desc, s.start_date desc), '[]'::jsonb)
  from sheets s
  join me on true
  join stu st on st.sheet_id = s.id and st.student_id = me.sid
  left join ranked r on r.sheet_id = s.id and r.student_id = me.sid
  left join cls cl on cl.sheet_id = s.id
$function$;
