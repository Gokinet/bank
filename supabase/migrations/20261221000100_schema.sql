-- =============================================================================
-- Димс-Банк · 01 · Схема данных, последовательности, триггер регистрации
-- =============================================================================

create extension if not exists citext with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- ID профилей: 0 зарезервирован под администратора, обычные пользователи идут с 1.
create sequence if not exists public.profiles_id_seq
  as bigint
  start with 1
  increment by 1
  minvalue 1
  no maxvalue;

-- -----------------------------------------------------------------------------
-- profiles
-- -----------------------------------------------------------------------------
create table public.profiles (
  id            bigint primary key,
  auth_user_id  uuid not null unique references auth.users (id) on delete cascade,
  login         extensions.citext not null unique
                check (login::text ~ '^[a-z0-9_]{3,20}$'),
  full_name     text not null check (length(btrim(full_name)) > 0),
  role          text not null default 'пользователь'
                check (role in ('пользователь', 'админ')),
  status        text not null default 'неподтверждённый'
                check (status in ('неподтверждённый', 'гражданин', 'иностранец')),
  card_number   char(16) not null unique check (card_number ~ '^[0-9]{16}$'),
  balance       numeric(14,2) not null default 0 check (balance >= 0),
  created_at    timestamptz not null default now()
);

comment on table public.profiles is 'Профили пользователей банка. id = 0 — администратор.';

-- -----------------------------------------------------------------------------
-- transactions (журнал операций; from_id is null = система)
-- -----------------------------------------------------------------------------
create table public.transactions (
  id          bigserial primary key,
  from_id     bigint references public.profiles (id) on delete set null,
  to_id       bigint references public.profiles (id) on delete set null,
  amount      numeric(14,2) not null check (amount > 0),
  kind        text not null check (kind in (
                'transfer', 'admin_credit', 'loan_out', 'loan_repay',
                'deposit_open', 'deposit_close', 'deposit_interest')),
  comment     text,
  created_at  timestamptz not null default now()
);

create index transactions_from_idx on public.transactions (from_id, created_at desc);
create index transactions_to_idx   on public.transactions (to_id, created_at desc);
create index transactions_created_idx on public.transactions (created_at desc);

-- -----------------------------------------------------------------------------
-- loans
-- -----------------------------------------------------------------------------
create table public.loans (
  id          bigserial primary key,
  profile_id  bigint not null references public.profiles (id) on delete cascade,
  principal   numeric(14,2) not null check (principal > 0),
  rate        numeric(5,2) not null check (rate >= 0),
  debt        numeric(14,2) not null check (debt >= 0),
  status      text not null default 'active' check (status in ('active', 'closed')),
  issued_at   timestamptz not null default now(),
  closed_at   timestamptz
);

-- Не более одного активного кредита на пользователя (защита на уровне БД).
create unique index loans_one_active_per_profile
  on public.loans (profile_id) where status = 'active';

-- -----------------------------------------------------------------------------
-- deposits
-- -----------------------------------------------------------------------------
create table public.deposits (
  id          bigserial primary key,
  profile_id  bigint not null references public.profiles (id) on delete cascade,
  principal   numeric(14,2) not null check (principal > 0),
  rate        numeric(5,2) not null check (rate >= 0),
  body        numeric(14,2) not null check (body >= 0),
  status      text not null default 'active' check (status in ('active', 'closed')),
  opened_at   timestamptz not null default now(),
  closed_at   timestamptz
);

create index deposits_profile_idx on public.deposits (profile_id, opened_at desc);

-- -----------------------------------------------------------------------------
-- settings (ровно одна строка, id = 1)
-- -----------------------------------------------------------------------------
create table public.settings (
  id                 integer primary key default 1 check (id = 1),
  loan_rate          numeric(5,2) not null default 20 check (loan_rate >= 0),
  deposit_rate       numeric(5,2) not null default 8 check (deposit_rate >= 0),
  last_accrual_date  date,
  updated_at         timestamptz not null default now()
);

insert into public.settings (id) values (1) on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- Регистрация: auth.users -> profiles
--   * логин и ФИО берутся из raw_user_meta_data (их пишет только наш signUp);
--   * роль и статус НИКОГДА не берутся из метаданных пользователя;
--   * admin@bank.local -> id 0, роль «админ», статус «гражданин»;
--   * остальные -> nextval(profiles_id_seq), «пользователь» / «неподтверждённый».
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_login     text;
  v_full_name text;
  v_id        bigint;
  v_role      text := 'пользователь';
  v_status    text := 'неподтверждённый';
  v_card      char(16);
  v_attempt   integer := 0;
begin
  v_login := lower(btrim(coalesce(new.raw_user_meta_data ->> 'login', split_part(new.email, '@', 1))));
  v_full_name := btrim(coalesce(new.raw_user_meta_data ->> 'full_name', ''));

  if lower(new.email) = 'admin@bank.local' then
    v_login := 'admin';
    v_id := 0;
    v_role := 'админ';
    v_status := 'гражданин';
    v_full_name := coalesce(nullif(v_full_name, ''), 'Администратор');
  else
    if v_login = 'admin' then
      raise exception 'Логин admin зарезервирован';
    end if;
    -- Занятость логина проверяем ДО nextval (под advisory-lock, чтобы две
    -- одновременные регистрации одного логина не гонялись): неудачная попытка
    -- не «съедает» номер, и ID новых пользователей идут без пропусков.
    perform pg_advisory_xact_lock(hashtext('dims_login:' || v_login));
    if exists (select 1 from public.profiles p where p.login = v_login) then
      raise exception 'Логин % уже занят', v_login;
    end if;
    v_id := nextval('public.profiles_id_seq');
  end if;

  -- Генерируем уникальный 16-значный номер карты (BIN 4000).
  loop
    v_card := ('4000' || lpad((floor(random() * 1000000000000))::bigint::text, 12, '0'))::char(16);
    exit when not exists (select 1 from public.profiles p where p.card_number = v_card);
    v_attempt := v_attempt + 1;
    if v_attempt > 100 then
      raise exception 'Не удалось сгенерировать уникальный номер карты';
    end if;
  end loop;

  insert into public.profiles (id, auth_user_id, login, full_name, role, status, card_number, balance)
  values (
    v_id,
    new.id,
    v_login,
    coalesce(nullif(v_full_name, ''), v_login),
    v_role,
    v_status,
    v_card,
    0
  );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

revoke all on function public.handle_new_user() from public, anon, authenticated;
