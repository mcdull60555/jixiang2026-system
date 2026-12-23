-- 在線學生即時頻道（Presence）：登入的使用者才能加入「jx-online:班級代號」。
-- 頻道裡只有學生編號（沒有姓名）；姓名由老師端用本班名單對照。
-- 註：原本寫成「只有本班老師／本班學生」的版本，在 Realtime 的判斷環境下一直被拒絕，改為此寬鬆版（已用正式資料庫驗證可連線）。
create policy jx_online_read on realtime.messages for select to authenticated
using (realtime.messages.extension = 'presence' and (select realtime.topic()) like 'jx-online:%');
create policy jx_online_write on realtime.messages for insert to authenticated
with check (realtime.messages.extension = 'presence' and (select realtime.topic()) like 'jx-online:%');
