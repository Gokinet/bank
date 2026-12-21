-- =============================================================================
-- Димс-Банк · 05 · Лента операций пользователя
--   RLS на transactions позволяет читать только свои строки, но не даёт
--   присоединить логины/имена контрагентов (их профили закрыты RLS).
--   Функция возвращает ТОЛЬКО операции текущего пользователя (auth.uid()),
--   обогащённые именами сторон, с фильтром по типу и пагинацией.
-- =============================================================================

create or replace function public.my_transactions(
  p_kind   text    default null,
  p_limit  integer default 10,
  p_offset integer default 0
)
returns table (
  id          bigint,
  from_id     bigint,
  to_id       bigint,
  from_login  text,
  from_name   text,
  to_login    text,
  to_name     text,
  amount      numeric(14,2),
  kind        text,
  comment     text,
  created_at  timestamptz,
  total_count bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with me as (
    select p.id from public.profiles p where p.auth_user_id = auth.uid()
  )
  select
    t.id,
    t.from_id,
    t.to_id,
    pf.login::text as from_login,
    pf.full_name    as from_name,
    pt.login::text  as to_login,
    pt.full_name    as to_name,
    t.amount,
    t.kind,
    t.comment,
    t.created_at,
    count(*) over () as total_count
  from public.transactions t
  join me on true
  left join public.profiles pf on pf.id = t.from_id
  left join public.profiles pt on pt.id = t.to_id
  where (t.from_id = me.id or t.to_id = me.id)
    and (p_kind is null or p_kind = '' or t.kind = p_kind)
  order by t.created_at desc, t.id desc
  limit greatest(1, least(coalesce(p_limit, 10), 100))
  offset greatest(0, coalesce(p_offset, 0));
$$;

revoke all on function public.my_transactions(text, integer, integer) from public, anon;
grant execute on function public.my_transactions(text, integer, integer) to authenticated;
