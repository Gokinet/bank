-- =============================================================================
-- Димс-Банк · 03 · RLS и права доступа
--   * клиент (anon / authenticated) читает только разрешённые строки;
--   * INSERT / UPDATE / DELETE для клиента запрещены на всех таблицах;
--   * все изменения — только через SECURITY DEFINER RPC (см. 02_rpc.sql).
-- =============================================================================

alter table public.profiles     enable row level security;
alter table public.transactions enable row level security;
alter table public.loans        enable row level security;
alter table public.deposits     enable row level security;
alter table public.settings     enable row level security;

-- -----------------------------------------------------------------------------
-- Привилегии на таблицы и последовательности
-- -----------------------------------------------------------------------------
revoke all on table public.profiles, public.transactions, public.loans, public.deposits, public.settings
  from anon, authenticated;

revoke all on sequence public.profiles_id_seq, public.transactions_id_seq,
  public.loans_id_seq, public.deposits_id_seq
  from anon, authenticated;

grant select on table public.profiles, public.transactions, public.loans, public.deposits, public.settings
  to authenticated;

-- service_role (сервер) сохраняет полный доступ для serving/admin-задач.
grant all on table public.profiles, public.transactions, public.loans, public.deposits, public.settings
  to service_role;
grant all on sequence public.profiles_id_seq, public.transactions_id_seq,
  public.loans_id_seq, public.deposits_id_seq
  to service_role;

-- -----------------------------------------------------------------------------
-- profiles: своя строка или админ
-- -----------------------------------------------------------------------------
drop policy if exists profiles_select_own_or_admin on public.profiles;
create policy profiles_select_own_or_admin
  on public.profiles
  for select
  to authenticated
  using (auth_user_id = auth.uid() or (select public.is_admin()));

-- -----------------------------------------------------------------------------
-- transactions: где я отправитель или получатель; админ видит все
-- -----------------------------------------------------------------------------
drop policy if exists transactions_select_own_or_admin on public.transactions;
create policy transactions_select_own_or_admin
  on public.transactions
  for select
  to authenticated
  using (
    from_id = (select public.current_profile_id())
    or to_id = (select public.current_profile_id())
    or (select public.is_admin())
  );

-- -----------------------------------------------------------------------------
-- loans: свои или все для админа
-- -----------------------------------------------------------------------------
drop policy if exists loans_select_own_or_admin on public.loans;
create policy loans_select_own_or_admin
  on public.loans
  for select
  to authenticated
  using (profile_id = (select public.current_profile_id()) or (select public.is_admin()));

-- -----------------------------------------------------------------------------
-- deposits: свои или все для админа
-- -----------------------------------------------------------------------------
drop policy if exists deposits_select_own_or_admin on public.deposits;
create policy deposits_select_own_or_admin
  on public.deposits
  for select
  to authenticated
  using (profile_id = (select public.current_profile_id()) or (select public.is_admin()));

-- -----------------------------------------------------------------------------
-- settings: чтение всем авторизованным, запись только через RPC админа
-- -----------------------------------------------------------------------------
drop policy if exists settings_select_authenticated on public.settings;
create policy settings_select_authenticated
  on public.settings
  for select
  to authenticated
  using (true);

-- Политик на INSERT / UPDATE / DELETE нет намеренно: RLS deny by default.
