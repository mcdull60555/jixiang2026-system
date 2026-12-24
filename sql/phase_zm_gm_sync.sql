-- GM 測試角色跨裝置同步：每個老師帳號一份，和學生資料完全分開
create table if not exists public.game_gm (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  state jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.game_gm enable row level security;
revoke all on public.game_gm from anon, authenticated;

create or replace function public.game_gm_load() returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role in ('teacher', 'admin')) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return (select state from public.game_gm where profile_id = auth.uid());
end $$;

create or replace function public.game_gm_save(p_state jsonb) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role in ('teacher', 'admin')) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_state is null or jsonb_typeof(p_state) <> 'object' or length(p_state::text) > 100000 then
    raise exception 'bad state';
  end if;
  insert into public.game_gm (profile_id, state) values (auth.uid(), p_state)
  on conflict (profile_id) do update set state = excluded.state, updated_at = now();
end $$;

revoke all on function public.game_gm_load(), public.game_gm_save(jsonb) from public, anon;
grant execute on function public.game_gm_load(), public.game_gm_save(jsonb) to authenticated;
