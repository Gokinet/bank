-- =============================================================================
-- Димс-Банк · seed.sql · тестовые аккаунты
--   admin / admin12345  → id 0, роль «админ»,      статус «гражданин»,        100 000.00 D₽
--   ivan  / ivan12345   → id 1, роль «пользователь», статус «гражданин»,         5 000.00 D₽
--   petr  / petr12345   → id 2, роль «пользователь», статус «неподтверждённый»,  1 250.00 D₽
--
-- Запуск: Supabase Dashboard → SQL Editor (весь файл) либо `supabase db reset`.
-- Скрипт идемпотентен: повторный запуск ничего не дублирует.
-- Внимание: это ТОЛЬКО демо-данные. В продакшене смените пароли.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Администратор: профиль создаёт триггер handle_new_user (id = 0)
-- -----------------------------------------------------------------------------
do $$
declare
  v_uid   uuid := gen_random_uuid();
  v_email text := 'admin@bank.local';
begin
  if not exists (select 1 from auth.users where email = v_email) then
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      '00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated',
      v_email, extensions.crypt('admin12345', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"login":"admin","full_name":"Администратор Банка"}'::jsonb,
      now(), now(), '', '', '', ''
    );

    insert into auth.identities (
      id, provider_id, user_id, identity_data, provider,
      last_sign_in_at, created_at, updated_at
    ) values (
      gen_random_uuid(), v_uid::text, v_uid,
      jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true, 'phone_verified', false),
      'email', now(), now(), now()
    );
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Тестовые пользователи: id 1 (ivan) и id 2 (petr) выдаёт profiles_id_seq
-- -----------------------------------------------------------------------------
do $$
declare
  v_uid   uuid;
  v_email text;
  v_meta  jsonb;
  v_users jsonb := jsonb_build_array(
    jsonb_build_object('login', 'ivan', 'password', 'ivan12345', 'full_name', 'Иван Петров'),
    jsonb_build_object('login', 'petr', 'password', 'petr12345', 'full_name', 'Пётр Сидоров')
  );
  v_user  jsonb;
begin
  for v_user in select value from jsonb_array_elements(v_users)
  loop
    v_email := (v_user ->> 'login') || '@bank.local';
    if not exists (select 1 from auth.users where email = v_email) then
      v_uid := gen_random_uuid();
      v_meta := jsonb_build_object('login', v_user ->> 'login', 'full_name', v_user ->> 'full_name');

      insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change
      ) values (
        '00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated',
        v_email, extensions.crypt(v_user ->> 'password', extensions.gen_salt('bf')), now(),
        '{"provider":"email","providers":["email"]}'::jsonb, v_meta,
        now(), now(), '', '', '', ''
      );

      insert into auth.identities (
        id, provider_id, user_id, identity_data, provider,
        last_sign_in_at, created_at, updated_at
      ) values (
        gen_random_uuid(), v_uid::text, v_uid,
        jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true, 'phone_verified', false),
        'email', now(), now(), now()
      );
    end if;
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Статусы и балансы (только для сид-пользователей)
-- -----------------------------------------------------------------------------
update public.profiles
set role = 'админ', status = 'гражданин', balance = 100000.00
where login = 'admin';

update public.profiles
set status = 'гражданин', balance = 5000.00
where login = 'ivan';

update public.profiles
set status = 'неподтверждённый', balance = 1250.00
where login = 'petr';

-- -----------------------------------------------------------------------------
-- 4. Стартовые операции, объясняющие баланс (чтобы история была не пустой)
-- -----------------------------------------------------------------------------
insert into public.transactions (from_id, to_id, amount, kind, comment, created_at)
select 0, p.id, p.balance, 'admin_credit', 'Стартовое начисление (демо-данные)', now() - interval '1 day'
from public.profiles p
where p.login in ('ivan', 'petr')
  and p.balance > 0
  and not exists (
    select 1 from public.transactions t
    where t.to_id = p.id and t.kind = 'admin_credit'
  );

-- -----------------------------------------------------------------------------
-- 5. Настройки (на случай, если строка была удалена)
-- -----------------------------------------------------------------------------
insert into public.settings (id, loan_rate, deposit_rate)
values (1, 20.00, 8.00)
on conflict (id) do nothing;
