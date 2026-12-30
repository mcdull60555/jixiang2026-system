-- 老師端補考名單：記錄這位學生的補考卷是否已發（勾選的時間；null = 還沒發）
alter table public.exam_makeup_requests add column if not exists paper_given_at timestamptz;
