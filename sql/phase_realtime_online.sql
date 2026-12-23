-- 在線學生即時頻道（Presence）：只有登入的本班老師、本班學生可加入「jx-online:班級代號」
create policy jx_online_read on realtime.messages for select to authenticated
using (
  realtime.messages.extension = 'presence'
  and (
    ((select private.is_teacher()) and (select realtime.topic()) = 'jx-online:' || (select private.my_class_id()))
    or exists (select 1 from public.class_students cs
               where cs.student_id = (select private.my_student_id())
                 and (select realtime.topic()) = 'jx-online:' || cs.class_id)
  )
);
create policy jx_online_write on realtime.messages for insert to authenticated
with check (
  realtime.messages.extension = 'presence'
  and (
    ((select private.is_teacher()) and (select realtime.topic()) = 'jx-online:' || (select private.my_class_id()))
    or exists (select 1 from public.class_students cs
               where cs.student_id = (select private.my_student_id())
                 and (select realtime.topic()) = 'jx-online:' || cs.class_id)
  )
);
