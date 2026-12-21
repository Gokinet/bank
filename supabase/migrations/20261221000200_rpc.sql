-- =============================================================================
-- Димс-Банк · 02 · RPC: все денежные операции (SECURITY DEFINER)
--   * клиент не имеет прав на прямые UPDATE таблиц;
--   * каждая операция атомарна, строки блокируются FOR UPDATE;
--   * все суммы проверяются на сервере и округляются half-up до 2 знаков;
--   * автор операции определяется только через auth.uid().
-- =============================================================================

-- Максимально допустимая сумма для numeric(14,2)
-- 999 999 999 999.99

-- -----------------------------------------------------------------------------
-- Вспомогательные функции
-- -----------------------------------------------------------------------------
create or replace function public.current_profile_id()
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select p.id from public.profiles p where p.auth_user_id = auth.uid() limit 1;
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.auth_user_id = auth.uid() and p.role = 'админ'
  );
$$;

-- Внутренняя проверка роли. Возвращает профиль администратора.
create or replace function public.require_admin()
returns public.profiles
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_profile public.profiles%rowtype;
begin
  select * into v_profile from public.profiles p where p.auth_user_id = auth.uid();
  if not found then
    raise exception 'Профиль не найден' using errcode = 'P0001';
  end if;
  if v_profile.role <> 'админ' then
    raise exception 'Недостаточно прав: требуется роль администратора' using errcode = '42501';
  end if;
  return v_profile;
end;
$$;

revoke all on function public.require_admin() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- transfer — перевод по номеру карты, логину или ID
-- -----------------------------------------------------------------------------
create or replace function public.transfer(
  p_recipient text,
  p_amount numeric,
  p_comment text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_me      public.profiles%rowtype;
  v_to      public.profiles%rowtype;
  v_amount  numeric(14,2);
  v_raw     text := btrim(coalesce(p_recipient, ''));
  v_digits  text;
  v_comment text := nullif(btrim(coalesce(p_comment, '')), '');
  v_tx_id   bigint;
begin
  if v_uid is null then
    raise exception 'Требуется авторизация' using errcode = 'P0001';
  end if;
  if v_raw = '' then
    raise exception 'Укажите получателя: номер карты, логин или ID' using errcode = 'P0001';
  end if;
  if p_amount is null then
    raise exception 'Укажите сумму перевода' using errcode = 'P0001';
  end if;

  v_amount := round(p_amount, 2);
  if v_amount < 1.00 then
    raise exception 'Минимальная сумма перевода — 1.00 D₽' using errcode = 'P0001';
  end if;
  if v_amount > 999999999999.99 then
    raise exception 'Сумма перевода слишком велика' using errcode = 'P0001';
  end if;

  select * into v_me from public.profiles p where p.auth_user_id = v_uid;
  if not found then
    raise exception 'Профиль не найден' using errcode = 'P0001';
  end if;

  -- Автоопределение получателя: 16 цифр -> карта, 1-18 цифр -> ID, иначе логин.
  -- Если числовой ввод не найден как карта/ID, пробуем его как логин: логин по
  -- ТЗ может состоять из одних цифр (например, «12345»).
  v_digits := regexp_replace(v_raw, '[\s-]', '', 'g');

  if v_digits ~ '^[0-9]{16}$' then
    select * into v_to from public.profiles p where p.card_number = v_digits::char(16);
    if not found then
      select * into v_to from public.profiles p where lower(p.login::text) = lower(v_digits);
    end if;
  elsif v_raw ~ '^[0-9]{1,18}$' then
    select * into v_to from public.profiles p where p.id = v_raw::bigint;
    if not found then
      select * into v_to from public.profiles p where lower(p.login::text) = lower(v_raw);
    end if;
  else
    select * into v_to from public.profiles p
    where lower(p.login::text) = lower(regexp_replace(v_raw, '^@', ''));
  end if;

  if not found then
    raise exception 'Получатель не найден' using errcode = 'P0001';
  end if;
  if v_to.id = v_me.id then
    raise exception 'Нельзя перевести самому себе' using errcode = 'P0001';
  end if;

  -- Блокируем обе строки в порядке возрастания id — защита от дедлоков.
  perform 1 from public.profiles p
  where p.id in (v_me.id, v_to.id)
  order by p.id
  for update;

  select * into v_me from public.profiles p where p.id = v_me.id;
  select * into v_to from public.profiles p where p.id = v_to.id;

  if v_me.balance < v_amount then
    raise exception 'Недостаточно средств на балансе' using errcode = 'P0001';
  end if;
  if v_to.balance + v_amount > 999999999999.99 then
    raise exception 'Превышен максимальный баланс получателя' using errcode = 'P0001';
  end if;

  update public.profiles set balance = balance - v_amount where id = v_me.id;
  update public.profiles set balance = balance + v_amount where id = v_to.id;

  insert into public.transactions (from_id, to_id, amount, kind, comment)
  values (v_me.id, v_to.id, v_amount, 'transfer', v_comment)
  returning id into v_tx_id;

  return jsonb_build_object(
    'ok', true,
    'transaction_id', v_tx_id,
    'amount', v_amount,
    'to_id', v_to.id,
    'to_login', v_to.login::text,
    'to_name', v_to.full_name
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- take_loan — выдача кредита (только гражданин / иностранец)
-- -----------------------------------------------------------------------------
create or replace function public.take_loan(p_amount numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_me     public.profiles%rowtype;
  v_amount numeric(14,2);
  v_rate   numeric(5,2);
  v_loan   public.loans%rowtype;
begin
  if v_uid is null then
    raise exception 'Требуется авторизация' using errcode = 'P0001';
  end if;

  select * into v_me from public.profiles p where p.auth_user_id = v_uid for update;
  if not found then
    raise exception 'Профиль не найден' using errcode = 'P0001';
  end if;
  if v_me.status not in ('гражданин', 'иностранец') then
    raise exception 'Кредиты доступны только после подтверждения статуса' using errcode = 'P0001';
  end if;

  if p_amount is null then
    raise exception 'Укажите сумму кредита' using errcode = 'P0001';
  end if;
  v_amount := round(p_amount, 2);
  if v_amount < 1.00 then
    raise exception 'Минимальная сумма кредита — 1.00 D₽' using errcode = 'P0001';
  end if;
  if v_amount > 100000.00 then
    raise exception 'Максимальная сумма кредита — 100 000.00 D₽' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.loans l where l.profile_id = v_me.id and l.status = 'active'
  ) then
    raise exception 'У вас уже есть активный кредит' using errcode = 'P0001';
  end if;

  if v_me.balance + v_amount > 999999999999.99 then
    raise exception 'Превышен максимальный баланс' using errcode = 'P0001';
  end if;

  select s.loan_rate into v_rate from public.settings s where s.id = 1;
  if v_rate is null then
    raise exception 'Настройки банка недоступны' using errcode = 'P0001';
  end if;

  insert into public.loans (profile_id, principal, rate, debt, status)
  values (v_me.id, v_amount, v_rate, v_amount, 'active')
  returning * into v_loan;

  update public.profiles set balance = balance + v_amount where id = v_me.id;

  insert into public.transactions (from_id, to_id, amount, kind, comment)
  values (null, v_me.id, v_amount, 'loan_out', 'Выдача кредита #' || v_loan.id);

  return jsonb_build_object(
    'ok', true, 'loan_id', v_loan.id, 'amount', v_amount, 'rate', v_rate
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- repay_loan — частичное или полное погашение кредита
-- -----------------------------------------------------------------------------
create or replace function public.repay_loan(p_amount numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_me     public.profiles%rowtype;
  v_loan   public.loans%rowtype;
  v_amount numeric(14,2);
  v_pay    numeric(14,2);
  v_closed boolean := false;
begin
  if v_uid is null then
    raise exception 'Требуется авторизация' using errcode = 'P0001';
  end if;
  if p_amount is null then
    raise exception 'Укажите сумму погашения' using errcode = 'P0001';
  end if;

  v_amount := round(p_amount, 2);
  if v_amount < 0.01 then
    raise exception 'Сумма погашения должна быть больше нуля' using errcode = 'P0001';
  end if;

  select * into v_me from public.profiles p where p.auth_user_id = v_uid for update;
  if not found then
    raise exception 'Профиль не найден' using errcode = 'P0001';
  end if;

  select * into v_loan from public.loans l
  where l.profile_id = v_me.id and l.status = 'active'
  for update;

  if not found then
    raise exception 'У вас нет активного кредита' using errcode = 'P0001';
  end if;

  if v_me.balance < v_amount then
    raise exception 'Недостаточно средств на балансе' using errcode = 'P0001';
  end if;

  -- Больше долга списать нельзя: погашаем ровно остаток.
  v_pay := least(v_amount, v_loan.debt);

  update public.profiles set balance = balance - v_pay where id = v_me.id;

  update public.loans
  set debt = debt - v_pay,
      status = case when debt - v_pay <= 0 then 'closed' else 'active' end,
      closed_at = case when debt - v_pay <= 0 then now() else null end
  where id = v_loan.id;

  v_closed := (v_loan.debt - v_pay) <= 0;

  insert into public.transactions (from_id, to_id, amount, kind, comment)
  values (v_me.id, null, v_pay, 'loan_repay', 'Погашение кредита #' || v_loan.id);

  return jsonb_build_object(
    'ok', true,
    'paid', v_pay,
    'closed', v_closed,
    'debt_left', greatest(v_loan.debt - v_pay, 0)
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- open_deposit — открытие вклада (только гражданин / иностранец)
-- -----------------------------------------------------------------------------
create or replace function public.open_deposit(p_amount numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_me      public.profiles%rowtype;
  v_amount  numeric(14,2);
  v_rate    numeric(5,2);
  v_deposit public.deposits%rowtype;
begin
  if v_uid is null then
    raise exception 'Требуется авторизация' using errcode = 'P0001';
  end if;

  select * into v_me from public.profiles p where p.auth_user_id = v_uid for update;
  if not found then
    raise exception 'Профиль не найден' using errcode = 'P0001';
  end if;
  if v_me.status not in ('гражданин', 'иностранец') then
    raise exception 'Вклады доступны только после подтверждения статуса' using errcode = 'P0001';
  end if;

  if p_amount is null then
    raise exception 'Укажите сумму вклада' using errcode = 'P0001';
  end if;
  v_amount := round(p_amount, 2);
  if v_amount < 100.00 then
    raise exception 'Минимальная сумма вклада — 100.00 D₽' using errcode = 'P0001';
  end if;
  if v_me.balance < v_amount then
    raise exception 'Недостаточно средств на балансе' using errcode = 'P0001';
  end if;

  select s.deposit_rate into v_rate from public.settings s where s.id = 1;
  if v_rate is null then
    raise exception 'Настройки банка недоступны' using errcode = 'P0001';
  end if;

  update public.profiles set balance = balance - v_amount where id = v_me.id;

  insert into public.deposits (profile_id, principal, rate, body, status)
  values (v_me.id, v_amount, v_rate, v_amount, 'active')
  returning * into v_deposit;

  insert into public.transactions (from_id, to_id, amount, kind, comment)
  values (v_me.id, null, v_amount, 'deposit_open', 'Открытие вклада #' || v_deposit.id);

  return jsonb_build_object(
    'ok', true, 'deposit_id', v_deposit.id, 'amount', v_amount, 'rate', v_rate
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- close_deposit — закрытие вклада: тело + проценты возвращаются на баланс
-- -----------------------------------------------------------------------------
create or replace function public.close_deposit(p_deposit_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_me       public.profiles%rowtype;
  v_deposit  public.deposits%rowtype;
  v_interest numeric(14,2);
begin
  if v_uid is null then
    raise exception 'Требуется авторизация' using errcode = 'P0001';
  end if;
  if p_deposit_id is null then
    raise exception 'Вклад не указан' using errcode = 'P0001';
  end if;

  select * into v_me from public.profiles p where p.auth_user_id = v_uid for update;
  if not found then
    raise exception 'Профиль не найден' using errcode = 'P0001';
  end if;

  select * into v_deposit from public.deposits d
  where d.id = p_deposit_id and d.profile_id = v_me.id
  for update;

  if not found then
    raise exception 'Вклад не найден' using errcode = 'P0001';
  end if;
  if v_deposit.status <> 'active' then
    raise exception 'Вклад уже закрыт' using errcode = 'P0001';
  end if;
  if v_me.balance + v_deposit.body > 999999999999.99 then
    raise exception 'Превышен максимальный баланс' using errcode = 'P0001';
  end if;

  v_interest := round(v_deposit.body - v_deposit.principal, 2);

  update public.deposits
  set status = 'closed', closed_at = now()
  where id = v_deposit.id;

  update public.profiles
  set balance = balance + v_deposit.body
  where id = v_me.id;

  insert into public.transactions (from_id, to_id, amount, kind, comment)
  values (null, v_me.id, v_deposit.body, 'deposit_close',
          'Закрытие вклада #' || v_deposit.id || ', проценты ' || v_interest || ' D₽');

  return jsonb_build_object(
    'ok', true,
    'deposit_id', v_deposit.id,
    'amount', v_deposit.body,
    'interest', v_interest
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- admin_credit — начисление димсов (только админ)
-- -----------------------------------------------------------------------------
create or replace function public.admin_credit(
  p_profile_id bigint,
  p_amount numeric,
  p_comment text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin   public.profiles%rowtype;
  v_target  public.profiles%rowtype;
  v_amount  numeric(14,2);
  v_comment text := nullif(btrim(coalesce(p_comment, '')), '');
  v_tx_id   bigint;
begin
  v_admin := public.require_admin();

  if p_profile_id is null then
    raise exception 'Пользователь не указан' using errcode = 'P0001';
  end if;
  if p_amount is null then
    raise exception 'Укажите сумму начисления' using errcode = 'P0001';
  end if;

  v_amount := round(p_amount, 2);
  if v_amount <= 0 then
    raise exception 'Сумма начисления должна быть больше нуля' using errcode = 'P0001';
  end if;
  if v_amount > 999999999999.99 then
    raise exception 'Сумма начисления слишком велика' using errcode = 'P0001';
  end if;

  select * into v_target from public.profiles p where p.id = p_profile_id for update;
  if not found then
    raise exception 'Пользователь не найден' using errcode = 'P0001';
  end if;
  if v_target.balance + v_amount > 999999999999.99 then
    raise exception 'Превышен максимальный баланс пользователя' using errcode = 'P0001';
  end if;

  update public.profiles set balance = balance + v_amount where id = v_target.id;

  insert into public.transactions (from_id, to_id, amount, kind, comment)
  values (v_admin.id, v_target.id, v_amount, 'admin_credit',
          coalesce(v_comment, 'Начисление администратором'))
  returning id into v_tx_id;

  return jsonb_build_object(
    'ok', true,
    'transaction_id', v_tx_id,
    'profile_id', v_target.id,
    'amount', v_amount,
    'balance', v_target.balance + v_amount
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- admin_set_status — смена статуса (только админ, не себе)
-- -----------------------------------------------------------------------------
create or replace function public.admin_set_status(p_profile_id bigint, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin  public.profiles%rowtype;
  v_target public.profiles%rowtype;
begin
  v_admin := public.require_admin();

  if p_status is null or p_status not in ('неподтверждённый', 'гражданин', 'иностранец') then
    raise exception 'Недопустимый статус' using errcode = 'P0001';
  end if;
  if p_profile_id is null then
    raise exception 'Пользователь не указан' using errcode = 'P0001';
  end if;
  if p_profile_id = v_admin.id then
    raise exception 'Нельзя изменить статус самому себе' using errcode = 'P0001';
  end if;

  select * into v_target from public.profiles p where p.id = p_profile_id for update;
  if not found then
    raise exception 'Пользователь не найден' using errcode = 'P0001';
  end if;

  update public.profiles set status = p_status where id = v_target.id;

  return jsonb_build_object(
    'ok', true, 'profile_id', v_target.id, 'status', p_status
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- admin_set_rates — ставки по кредитам и вкладам (только админ)
-- -----------------------------------------------------------------------------
create or replace function public.admin_set_rates(p_loan_rate numeric, p_deposit_rate numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin    public.profiles%rowtype;
  v_loan     numeric(5,2);
  v_deposit  numeric(5,2);
begin
  v_admin := public.require_admin();

  if p_loan_rate is null or p_deposit_rate is null then
    raise exception 'Укажите обе ставки' using errcode = 'P0001';
  end if;

  v_loan := round(p_loan_rate, 2);
  v_deposit := round(p_deposit_rate, 2);

  if v_loan < 0 or v_loan > 100 then
    raise exception 'Ставка по кредитам должна быть от 0 до 100%%' using errcode = 'P0001';
  end if;
  if v_deposit < 0 or v_deposit > 100 then
    raise exception 'Ставка по вкладам должна быть от 0 до 100%%' using errcode = 'P0001';
  end if;

  update public.settings
  set loan_rate = v_loan,
      deposit_rate = v_deposit,
      updated_at = now()
  where id = 1;

  return jsonb_build_object(
    'ok', true, 'loan_rate', v_loan, 'deposit_rate', v_deposit
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- admin_delete_user — удаление пользователя (только админ, не себя)
--   Удаляем auth.users, профиль уходит каскадом.
-- -----------------------------------------------------------------------------
create or replace function public.admin_delete_user(p_profile_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin  public.profiles%rowtype;
  v_target public.profiles%rowtype;
begin
  v_admin := public.require_admin();

  if p_profile_id is null then
    raise exception 'Пользователь не указан' using errcode = 'P0001';
  end if;
  if p_profile_id = v_admin.id then
    raise exception 'Нельзя удалить самого себя' using errcode = 'P0001';
  end if;

  select * into v_target from public.profiles p where p.id = p_profile_id for update;
  if not found then
    raise exception 'Пользователь не найден' using errcode = 'P0001';
  end if;
  if v_target.role = 'админ' then
    raise exception 'Нельзя удалить администратора' using errcode = 'P0001';
  end if;

  delete from auth.users where id = v_target.auth_user_id;

  return jsonb_build_object('ok', true, 'profile_id', v_target.id, 'login', v_target.login::text);
end;
$$;

-- -----------------------------------------------------------------------------
-- accrue_daily — ежедневное начисление процентов (pg_cron, 00:05 UTC)
--   Защита от повторного начисления: settings.last_accrual_date.
-- -----------------------------------------------------------------------------
create or replace function public.accrue_daily()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today      date := (now() at time zone 'utc')::date;
  v_settings   public.settings%rowtype;
  v_loan       public.loans%rowtype;
  v_deposit    public.deposits%rowtype;
  v_interest   numeric(14,2);
  v_loans      integer := 0;
  v_deposits   integer := 0;
begin
  -- Блокируем строку настроек: два параллельных вызова не начислят дважды.
  select * into v_settings from public.settings s where s.id = 1 for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'settings_missing');
  end if;

  if v_settings.last_accrual_date is not null and v_settings.last_accrual_date >= v_today then
    return jsonb_build_object(
      'ok', true, 'accrued', false, 'date', v_settings.last_accrual_date
    );
  end if;

  -- Кредиты: debt += debt * rate / 100 / 365
  for v_loan in
    select * from public.loans l where l.status = 'active' for update
  loop
    update public.loans
    set debt = least(round(v_loan.debt + v_loan.debt * v_loan.rate / 100 / 365, 2), 999999999999.99)
    where id = v_loan.id;
    v_loans := v_loans + 1;
  end loop;

  -- Вклады: body += body * rate / 100 / 365 (капитализация)
  for v_deposit in
    select * from public.deposits d where d.status = 'active' for update
  loop
    v_interest := round(v_deposit.body * v_deposit.rate / 100 / 365, 2);
    if v_interest > 0 then
      update public.deposits
      set body = least(v_deposit.body + v_interest, 999999999999.99)
      where id = v_deposit.id;

      insert into public.transactions (from_id, to_id, amount, kind, comment)
      values (null, v_deposit.profile_id, v_interest, 'deposit_interest',
              'Начисление процентов по вкладу #' || v_deposit.id);

      v_deposits := v_deposits + 1;
    end if;
  end loop;

  update public.settings
  set last_accrual_date = v_today, updated_at = now()
  where id = 1;

  return jsonb_build_object(
    'ok', true, 'accrued', true, 'date', v_today,
    'loans', v_loans, 'deposits', v_deposits
  );
end;
$$;

-- =============================================================================
-- Права на функции
--   * anon не может вызывать ничего, кроме чтения публичной информации (нет);
--   * admin-функции доступны authenticated, но внутри require_admin()
--     проверяет роль по auth.uid() — клиент не может подделать авторство;
--   * accrue_daily доступна только service_role / postgres (cron).
-- =============================================================================
revoke all on function public.current_profile_id() from public, anon;
revoke all on function public.is_admin() from public, anon;

revoke all on function public.transfer(text, numeric, text) from public, anon;
revoke all on function public.take_loan(numeric) from public, anon;
revoke all on function public.repay_loan(numeric) from public, anon;
revoke all on function public.open_deposit(numeric) from public, anon;
revoke all on function public.close_deposit(bigint) from public, anon;
revoke all on function public.admin_credit(bigint, numeric, text) from public, anon;
revoke all on function public.admin_set_status(bigint, text) from public, anon;
revoke all on function public.admin_set_rates(numeric, numeric) from public, anon;
revoke all on function public.admin_delete_user(bigint) from public, anon;
revoke all on function public.accrue_daily() from public, anon, authenticated;

grant execute on function public.current_profile_id() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.transfer(text, numeric, text) to authenticated;
grant execute on function public.take_loan(numeric) to authenticated;
grant execute on function public.repay_loan(numeric) to authenticated;
grant execute on function public.open_deposit(numeric) to authenticated;
grant execute on function public.close_deposit(bigint) to authenticated;
grant execute on function public.admin_credit(bigint, numeric, text) to authenticated;
grant execute on function public.admin_set_status(bigint, text) to authenticated;
grant execute on function public.admin_set_rates(numeric, numeric) to authenticated;
grant execute on function public.admin_delete_user(bigint) to authenticated;
-- accrue_daily вызывает pg_cron (роль postgres), а вручную — только service_role.
grant execute on function public.accrue_daily() to service_role;
