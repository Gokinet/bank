/**
 * Димс Банк · интеграционный тест базы данных на реальном PostgreSQL.
 *
 * Поднимает временный встроенный PostgreSQL (embedded-postgres), создаёт
 * Supabase-подобное окружение (роли anon / authenticated / service_role,
 * схема auth с users, identities и auth.uid()), применяет ВСЕ миграции из
 * supabase/migrations и seed.sql, затем проверяет критерии приёмки:
 *
 *   • регистрацию через триггер, последовательные ID, защиту от подделки роли;
 *   • RLS и запрет прямых изменений таблиц;
 *   • переводы по карте / логину / ID, лимиты, запрет перевода себе;
 *   • кредиты, вклады, погашения, ставки;
 *   • админ-функции и отказ обычным пользователям;
 *   • ежедневное начисление процентов и защиту от дублей;
 *   • ленту операций и удаление пользователей.
 *
 * Запуск:  npm run test:db
 */
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import EmbeddedPostgres from 'embedded-postgres';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const PORT = Number(process.env.DIMS_TEST_DB_PORT || 55439);
const DB_NAME = 'dims_bank_test';
const dataDir = path.join(os.tmpdir(), `dims-bank-pg-${Date.now()}`);

/* ──────────────────────────── запуск PostgreSQL ─────────────────────────── */

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'postgres',
  password: 'postgres',
  port: PORT,
  persistent: false,
  // На Windows initdb берёт локаль ОС (cp1251) — принудительно UTF-8, как в Supabase.
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: () => {},
  onError: () => {},
});

await pg.initialise();
await pg.start();
await pg.createDatabase(DB_NAME);

const client = pg.getPgClient(DB_NAME);
await client.connect();

/* ─────────────────────────────── утилиты ───────────────────────────────── */

let passed = 0;
const failures = [];

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  \u2713 ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.log(`  \u2717 ${name}`);
    console.log(`      ${String(error?.message ?? error).split('\n')[0]}`);
  }
}

function section(title) {
  console.log(`\n${title}`);
}

/** Запрос от имени владельца БД (как postgres в SQL Editor). */
async function q(sql, params = []) {
  return client.query(sql, params);
}

async function one(sql, params = []) {
  const res = await q(sql, params);
  return res.rows[0];
}

/**
 * Выполняет запрос от имени пользователя Supabase:
 *   uid  — значение auth.uid() (JWT sub), null для анонима;
 *   role — authenticated / anon / service_role.
 */
async function runAs(uid, sql, params = [], role = 'authenticated') {
  await client.query('begin');
  try {
    await client.query("select set_config('request.jwt.claim.sub', $1, true)", [uid ?? '']);
    await client.query(`set local role ${role}`);
    const res = await client.query(sql, params);
    await client.query('commit');
    return res;
  } catch (error) {
    await client.query('rollback');
    throw error;
  }
}

async function rpc(uid, call, params = [], role = 'authenticated') {
  const res = await runAs(uid, `select public.${call} as result`, params, role);
  return res.rows[0].result;
}

async function expectAsError(uid, sql, params, pattern, role = 'authenticated') {
  let caught = null;
  try {
    await runAs(uid, sql, params, role);
  } catch (error) {
    caught = error;
  }
  assert.ok(caught, `Ожидалась ошибка «${pattern}», но запрос выполнился успешно`);
  const message = String(caught.message ?? '');
  const matches = pattern instanceof RegExp ? pattern.test(message) : message.includes(pattern);
  assert.ok(matches, `Ожидалась ошибка «${pattern}», получено: ${message}`);
}

function expectRpcError(uid, call, params, pattern, role = 'authenticated') {
  return expectAsError(uid, `select public.${call}`, params, pattern, role);
}

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Баланс пользователя в D₽ (округлён до копеек, чтобы не ловить хвосты float в JS). */
const balance = async (login) =>
  round2(Number((await one('select balance from profiles where login = $1', [login])).balance));

async function createAuthUser(email, meta) {
  const row = await one(
    `insert into auth.users (
       instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
       raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
       confirmation_token, recovery_token, email_change_token_new, email_change
     ) values (
       '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
       $1, extensions.crypt('password123', extensions.gen_salt('bf')), now(),
       '{"provider":"email","providers":["email"]}'::jsonb, $2::jsonb, now(), now(), '', '', '', ''
     ) returning id`,
    [email, JSON.stringify(meta)],
  );
  return row.id;
}

/* ─────────────────────── Supabase-совместимый bootstrap ─────────────────── */

const bootstrap = `
  create schema if not exists extensions;
  create schema if not exists auth;

  create role anon nologin noinherit;
  create role authenticated nologin noinherit;
  create role service_role nologin noinherit bypassrls;

  grant usage on schema public to anon, authenticated, service_role;
  grant usage on schema auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

  create table auth.users (
    instance_id uuid,
    id uuid primary key default gen_random_uuid(),
    aud varchar(255),
    role varchar(255),
    email varchar(255) unique,
    encrypted_password varchar(255),
    email_confirmed_at timestamptz,
    raw_app_meta_data jsonb,
    raw_user_meta_data jsonb,
    created_at timestamptz,
    updated_at timestamptz,
    confirmation_token varchar(255),
    recovery_token varchar(255),
    email_change_token_new varchar(255),
    email_change varchar(255)
  );

  create table auth.identities (
    id uuid primary key default gen_random_uuid(),
    provider_id text not null,
    user_id uuid not null references auth.users (id) on delete cascade,
    identity_data jsonb not null,
    provider text not null,
    last_sign_in_at timestamptz,
    created_at timestamptz,
    updated_at timestamptz
  );

  -- Эмуляция Supabase auth.uid(): читает sub из настроек транзакции.
  create or replace function auth.uid() returns uuid
  language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

  grant execute on function auth.uid() to anon, authenticated, service_role;
`;

await q(bootstrap);

/* ─────────────────── применяем миграции и seed.sql ─────────────────────── */

const migrationsDir = path.join(root, 'supabase', 'migrations');
const migrationFiles = (await readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();
console.log(`Применяем миграции (${migrationFiles.length}):`);
for (const file of migrationFiles) {
  const sql = await readFile(path.join(migrationsDir, file), 'utf8');
  await q(sql);
  console.log(`  · ${file}`);
}
await q(await readFile(path.join(root, 'supabase', 'seed.sql'), 'utf8'));
console.log('  · seed.sql');
// Повторный запуск seed должен быть безопасным (идемпотентность).
await q(await readFile(path.join(root, 'supabase', 'seed.sql'), 'utf8'));

/* ────────────────────────────── состояние ─────────────────────────────── */

const profiles = await q('select id, login::text as login, role, status, card_number, balance, auth_user_id, full_name from public.profiles order by id');
const byLogin = Object.fromEntries(profiles.rows.map((p) => [p.login, p]));

const admin = byLogin.admin;
const ivan = byLogin.ivan;
const petr = byLogin.petr;
const UID = { admin: admin.auth_user_id, ivan: ivan.auth_user_id, petr: petr.auth_user_id };

/* ═══════════════════════════ 1. Схема и seed ═════════════════════════════ */

section('1. Схема, seed и базовые инварианты');

await test('seed создаёт ровно 3 профиля; id админа = 0, ivan = 1, petr = 2', () => {
  assert.equal(profiles.rows.length, 3);
  assert.equal(Number(admin.id), 0);
  assert.equal(Number(ivan.id), 1);
  assert.equal(Number(petr.id), 2);
});

await test('роли и статусы сид-пользователей соответствуют ТЗ', () => {
  assert.equal(admin.role, 'админ');
  assert.equal(admin.status, 'гражданин');
  assert.equal(admin.login, 'admin');
  assert.equal(ivan.role, 'пользователь');
  assert.equal(ivan.status, 'гражданин');
  assert.equal(petr.role, 'пользователь');
  assert.equal(petr.status, 'неподтверждённый');
});

await test('балансы сида: admin 100 000.00, ivan 5 000.00, petr 1 250.00', () => {
  assert.equal(Number(admin.balance), 100000);
  assert.equal(Number(ivan.balance), 5000);
  assert.equal(Number(petr.balance), 1250);
});

await test('номера карт — 16 цифр, уникальны', async () => {
  for (const p of profiles.rows) assert.match(p.card_number, /^\d{16}$/);
  const { count } = await one('select count(distinct card_number)::int as count from public.profiles');
  assert.equal(count, profiles.rows.length);
});

await test('settings: одна строка id = 1, ставки 20% и 8%', async () => {
  const rows = await q('select id, loan_rate, deposit_rate, last_accrual_date from public.settings');
  assert.equal(rows.rows.length, 1);
  assert.equal(Number(rows.rows[0].loan_rate), 20);
  assert.equal(Number(rows.rows[0].deposit_rate), 8);
  assert.equal(rows.rows[0].last_accrual_date, null);
});

await test('повторный seed не создаёт дублей пользователей и операций', async () => {
  const users = await one("select count(*)::int as c from auth.users");
  assert.equal(users.c, 3);
  const tx = await one("select count(*)::int as c from public.transactions where kind = 'admin_credit'");
  assert.equal(tx.c, 2);
});

/* ═══════════════════════ 2. Регистрация (триггер) ════════════════════════ */

section('2. Регистрация через триггер handle_new_user');

let mariaUid;
let maria;
let hacker;

await test('новый пользователь получает id = 3, роль «пользователь», статус «неподтверждённый»', async () => {
  mariaUid = await createAuthUser('maria@bank.local', { login: 'Maria', full_name: 'Мария Иванова' });
  maria = await one('select * from public.profiles where auth_user_id = $1', [mariaUid]);
  assert.equal(Number(maria.id), 3);
  assert.equal(maria.login, 'maria');
  assert.equal(maria.role, 'пользователь');
  assert.equal(maria.status, 'неподтверждённый');
  assert.equal(Number(maria.balance), 0);
  assert.match(maria.card_number, /^\d{16}$/);
  UID.maria = mariaUid;
});

await test('метаданные role/status от клиента игнорируются (нельзя стать админом)', async () => {
  const hackerUid = await createAuthUser('hacker@bank.local', {
    login: 'hacker',
    full_name: 'Хитрый Пользователь',
    role: 'админ',
    status: 'гражданин',
  });
  hacker = await one('select * from public.profiles where auth_user_id = $1', [hackerUid]);
  assert.equal(Number(hacker.id), 4);
  assert.equal(hacker.role, 'пользователь');
  assert.equal(hacker.status, 'неподтверждённый');
  UID.hacker = hackerUid;
});

await test('логин регистронезависим: «IVAN» отклоняется как занятый (и не тратит номер из последовательности)', async () => {
  const before = await one("select last_value::int as v from public.profiles_id_seq");
  await assert.rejects(
    () => createAuthUser('ivan2@bank.local', { login: 'IVAN', full_name: 'Другой Иван' }),
    /уже занят|duplicate key|profiles_login_key/i,
  );
  const after = await one("select last_value::int as v from public.profiles_id_seq");
  assert.equal(after.v, before.v);
});

await test('логин admin зарезервирован для служебного аккаунта', async () => {
  await assert.rejects(
    () => createAuthUser('impostor@bank.local', { login: 'admin', full_name: 'Лжец' }),
    /Логин admin зарезервирован/,
  );
});

/* ════════════════════════════ 3. RLS и права ════════════════════════════ */

section('3. RLS и запрет прямых изменений из клиента');

await test('обычный пользователь видит только свой профиль', async () => {
  const res = await runAs(UID.ivan, 'select id, login from public.profiles');
  assert.equal(res.rows.length, 1);
  assert.equal(Number(res.rows[0].id), 1);
});

await test('администратор видит все профили', async () => {
  const res = await runAs(UID.admin, 'select id from public.profiles');
  assert.ok(res.rows.length >= 5);
});

await test('RLS: чужой профиль не прочитать даже по id', async () => {
  const res = await runAs(UID.ivan, 'select * from public.profiles where id = 2');
  assert.equal(res.rows.length, 0);
});

await test('баланс нельзя изменить прямым UPDATE (нет прав)', async () => {
  await expectAsError(UID.ivan, 'update public.profiles set balance = 999999 where id = 1', [], /permission denied/i);
});

await test('роль и статус нельзя изменить прямым UPDATE', async () => {
  await expectAsError(UID.ivan, "update public.profiles set role = 'админ', status = 'гражданин' where id = 1", [], /permission denied/i);
  await expectAsError(UID.maria, "update public.profiles set status = 'гражданин' where id = 3", [], /permission denied/i);
});

await test('INSERT/DELETE в profiles и transactions запрещены', async () => {
  await expectAsError(UID.ivan, "insert into public.transactions (to_id, amount, kind) values (1, 100, 'admin_credit')", [], /permission denied/i);
  await expectAsError(UID.ivan, 'delete from public.transactions where id = 1', [], /permission denied/i);
  await expectAsError(UID.ivan, 'delete from public.profiles where id = 2', [], /permission denied/i);
  await expectAsError(UID.ivan, "insert into public.profiles (id, auth_user_id, login, full_name, card_number) values (99, gen_random_uuid(), 'x99', 'X', '4000000000000099')", [], /permission denied/i);
});

await test('ставки нельзя изменить прямым UPDATE в settings', async () => {
  await expectAsError(UID.admin, 'update public.settings set loan_rate = 1 where id = 1', [], /permission denied/i);
});

await test('settings доступны на чтение любому авторизованному', async () => {
  const res = await runAs(UID.maria, 'select loan_rate, deposit_rate from public.settings');
  assert.equal(res.rows.length, 1);
  assert.equal(Number(res.rows[0].loan_rate), 20);
});

await test('loans/deposits: запись напрямую запрещена', async () => {
  await expectAsError(UID.ivan, 'insert into public.loans (profile_id, principal, rate, debt) values (1, 1000, 1, 1000)', [], /permission denied/i);
  await expectAsError(UID.ivan, 'insert into public.deposits (profile_id, principal, rate, body) values (1, 1000, 1, 1000)', [], /permission denied/i);
});

await test('anon не может вызывать RPC; accrue_daily недоступна клиентам', async () => {
  await expectRpcError(null, "transfer('ivan', 10, null)", [], /permission denied/i, 'anon');
  await expectAsError(UID.ivan, 'select public.accrue_daily()', [], /permission denied/i);
  await expectAsError(UID.admin, 'select public.accrue_daily()', [], /permission denied/i);
});

await test('гранты функций: authenticated — да, anon — нет', async () => {
  const row = await one(`select
    has_function_privilege('authenticated', 'public.transfer(text,numeric,text)', 'EXECUTE') as transfer_auth,
    has_function_privilege('anon', 'public.transfer(text,numeric,text)', 'EXECUTE') as transfer_anon,
    has_function_privilege('authenticated', 'public.admin_credit(bigint,numeric,text)', 'EXECUTE') as credit_auth,
    has_function_privilege('anon', 'public.admin_credit(bigint,numeric,text)', 'EXECUTE') as credit_anon,
    has_function_privilege('authenticated', 'public.accrue_daily()', 'EXECUTE') as accrue_auth`);
  assert.equal(row.transfer_auth, true);
  assert.equal(row.transfer_anon, false);
  assert.equal(row.credit_auth, true);
  assert.equal(row.credit_anon, false);
  assert.equal(row.accrue_auth, false);
});

/* ═════════════════════════════ 4. Переводы ══════════════════════════════ */

section('4. Переводы: карта, логин, ID, лимиты, запрет себе');

let ivanBal = await balance('ivan');
let petrBal = await balance('petr');

await test('перевод по логину (регистр не важен): ivan → PETR 100.50', async () => {
  const r = await rpc(UID.ivan, "transfer('PETR', 100.50, 'тест перевода')");
  assert.equal(r.ok, true);
  assert.equal(Number(r.amount), 100.5);
  assert.equal(r.to_login, 'petr');
  ivanBal -= 100.5;
  petrBal += 100.5;
  assert.equal(await balance('ivan'), round2(ivanBal));
  assert.equal(await balance('petr'), round2(petrBal));
  const tx = await one('select from_id, to_id, amount, kind, comment from public.transactions where id = $1', [r.transaction_id]);
  assert.equal(Number(tx.from_id), 1);
  assert.equal(Number(tx.to_id), 2);
  assert.equal(Number(tx.amount), 100.5);
  assert.equal(tx.kind, 'transfer');
  assert.equal(tx.comment, 'тест перевода');
});

await test('перевод по номеру карты: petr → карта ivan 50.25', async () => {
  const r = await rpc(UID.petr, 'transfer($1, 50.25, null)', [ivan.card_number]);
  assert.equal(r.to_login, 'ivan');
  petrBal -= 50.25;
  ivanBal += 50.25;
  assert.equal(await balance('ivan'), round2(ivanBal));
  assert.equal(await balance('petr'), round2(petrBal));
});

await test('перевод по ID: ivan → ID 2, сумма 10.00', async () => {
  const r = await rpc(UID.ivan, "transfer('2', 10, '')");
  assert.equal(r.to_login, 'petr');
  ivanBal -= 10;
  petrBal += 10;
  assert.equal(await balance('ivan'), round2(ivanBal));
  assert.equal(await balance('petr'), round2(petrBal));
});

await test('неподтверждённый пользователь (petr до подтверждения) может переводить: 5.00 → ivan', async () => {
  const r = await rpc(UID.petr, "transfer('ivan', 5, null)");
  assert.equal(r.ok, true);
  petrBal -= 5;
  ivanBal += 5;
  assert.equal(await balance('ivan'), round2(ivanBal));
  assert.equal(await balance('petr'), round2(petrBal));
});

await test('нельзя перевести самому себе (логин, карта, ID)', async () => {
  await expectRpcError(UID.ivan, "transfer('ivan', 10, null)", [], 'Нельзя перевести самому себе');
  await expectRpcError(UID.ivan, 'transfer($1, 10, null)', [ivan.card_number], 'Нельзя перевести самому себе');
  await expectRpcError(UID.ivan, "transfer('1', 10, null)", [], 'Нельзя перевести самому себе');
  await expectRpcError(UID.ivan, "transfer('IVAN', 10, null)", [], 'Нельзя перевести самому себе');
});

await test('минимальная сумма перевода — 1.00 D₽ (0.99 отклоняется)', async () => {
  await expectRpcError(UID.ivan, "transfer('petr', 0.99, null)", [], 'Минимальная сумма перевода');
  await expectRpcError(UID.ivan, "transfer('petr', -100, null)", [], 'Минимальная сумма перевода');
});

await test('сумма ровно 1.00 D₽ проходит', async () => {
  const r = await rpc(UID.ivan, "transfer('petr', 1.00, null)");
  assert.equal(r.ok, true);
  ivanBal -= 1;
  petrBal += 1;
  assert.equal(await balance('ivan'), round2(ivanBal));
  assert.equal(await balance('petr'), round2(petrBal));
});

await test('перевод больше баланса блокируется, баланс не уходит в минус', async () => {
  const tooMuch = (await balance('ivan') + 1).toFixed(2);
  await expectRpcError(UID.ivan, "transfer('petr', $1, null)", [tooMuch], 'Недостаточно средств');
  assert.equal(await balance('ivan'), round2(ivanBal));
});

await test('перевод всей суммы (баланс становится 0) разрешён', async () => {
  const all = (await balance('petr')).toFixed(2);
  const r = await rpc(UID.petr, "transfer('ivan', $1, null)", [all]);
  assert.equal(r.ok, true);
  ivanBal += Number(all);
  petrBal = 0;
  assert.equal(await balance('petr'), 0);
  assert.equal(await balance('ivan'), round2(ivanBal));
});

await test('несуществующий получатель (логин, карта, ID) отклоняется', async () => {
  await expectRpcError(UID.ivan, "transfer('nobody_here', 10, null)", [], 'Получатель не найден');
  await expectRpcError(UID.ivan, "transfer('4000000000000000', 10, null)", [], 'Получатель не найден');
  await expectRpcError(UID.ivan, "transfer('99999', 10, null)", [], 'Получатель не найден');
});

await test('пустой получатель и отсутствие суммы отклоняются', async () => {
  await expectRpcError(UID.ivan, "transfer('', 10, null)", [], 'Укажите получателя');
  await expectRpcError(UID.ivan, "transfer('petr', null, null)", [], 'Укажите сумму');
});

await test('суммы округляются half-up до 2 знаков: 10.005 → 10.01', async () => {
  const r = await rpc(UID.ivan, "transfer('petr', 10.005, null)");
  assert.equal(Number(r.amount), 10.01);
  ivanBal -= 10.01;
  petrBal += 10.01;
  const tx = await one('select amount from public.transactions where id = $1', [r.transaction_id]);
  assert.equal(Number(tx.amount), 10.01);
});

await test('RLS: ivan видит только свои операции, админ — все', async () => {
  const own = await runAs(UID.ivan, 'select from_id, to_id from public.transactions');
  assert.ok(own.rows.length > 0);
  for (const row of own.rows) {
    assert.ok(Number(row.from_id) === 1 || Number(row.to_id) === 1, 'ivan видит чужую операцию');
  }
  const all = await runAs(UID.admin, 'select id from public.transactions');
  const total = await one('select count(*)::int as c from public.transactions');
  assert.equal(all.rows.length, total.c);
  const mariaRes = await runAs(UID.maria, 'select * from public.transactions');
  assert.equal(mariaRes.rows.length, 0);
});

/* ══════════════════════════════ 5. Кредиты ══════════════════════════════ */

section('5. Кредиты');

await test('неподтверждённый (petr) не может взять кредит', async () => {
  await expectRpcError(UID.petr, 'take_loan(1000)', [], 'Кредиты доступны только после подтверждения статуса');
});

await test('лимит 100 000.00 и минимум 1.00 проверяются на сервере', async () => {
  await expectRpcError(UID.ivan, 'take_loan(100000.01)', [], 'Максимальная сумма кредита');
  await expectRpcError(UID.ivan, 'take_loan(0.5)', [], 'Минимальная сумма кредита');
  await expectRpcError(UID.ivan, 'take_loan(-10)', [], 'Минимальная сумма кредита');
});

let ivanLoanId;

await test('ivan берёт кредит 20 000.00 под 20%: димсы зачисляются на баланс', async () => {
  const before = await balance('ivan');
  const r = await rpc(UID.ivan, 'take_loan(20000)');
  assert.equal(r.ok, true);
  assert.equal(Number(r.rate), 20);
  ivanLoanId = r.loan_id;
  ivanBal = before + 20000;
  assert.equal(await balance('ivan'), round2(ivanBal));

  const loan = await one('select * from public.loans where id = $1', [ivanLoanId]);
  assert.equal(Number(loan.principal), 20000);
  assert.equal(Number(loan.debt), 20000);
  assert.equal(Number(loan.rate), 20);
  assert.equal(loan.status, 'active');

  const tx = await one("select * from public.transactions where to_id = 1 and kind = 'loan_out' order by id desc limit 1");
  assert.equal(tx.from_id, null);
  assert.equal(Number(tx.amount), 20000);
});

await test('второй активный кредит запрещён', async () => {
  await expectRpcError(UID.ivan, 'take_loan(1000)', [], 'У вас уже есть активный кредит');
});

await test('RLS: ivan видит только свой кредит, maria — ни одного', async () => {
  const own = await runAs(UID.ivan, 'select * from public.loans');
  assert.equal(own.rows.length, 1);
  const other = await runAs(UID.maria, 'select * from public.loans');
  assert.equal(other.rows.length, 0);
});

await test('частичное погашение 5 000.00: долг 15 000.00, кредит остаётся активным', async () => {
  const before = await balance('ivan');
  const r = await rpc(UID.ivan, 'repay_loan(5000)');
  assert.equal(r.closed, false);
  assert.equal(Number(r.paid), 5000);
  assert.equal(Number(r.debt_left), 15000);
  ivanBal = before - 5000;
  assert.equal(await balance('ivan'), round2(ivanBal));

  const loan = await one('select * from public.loans where id = $1', [ivanLoanId]);
  assert.equal(loan.status, 'active');
  assert.equal(Number(loan.debt), 15000);
  assert.equal(loan.closed_at, null);
});

await test('погашение больше баланса отклоняется', async () => {
  const tooMuch = (await balance('ivan') + 1).toFixed(2);
  await expectRpcError(UID.ivan, 'repay_loan($1)', [tooMuch], 'Недостаточно средств');
});

await test('сумма больше долга: списывается только остаток долга, кредит закрывается', async () => {
  const before = await balance('ivan');
  const r = await rpc(UID.ivan, 'repay_loan(20000)');
  assert.equal(r.closed, true);
  assert.equal(Number(r.paid), 15000);
  assert.equal(Number(r.debt_left), 0);
  ivanBal = before - 15000;
  assert.equal(await balance('ivan'), round2(ivanBal));

  const loan = await one('select * from public.loans where id = $1', [ivanLoanId]);
  assert.equal(loan.status, 'closed');
  assert.equal(Number(loan.debt), 0);
  assert.ok(loan.closed_at);
});

await test('погашение без активного кредита отклоняется', async () => {
  await expectRpcError(UID.ivan, 'repay_loan(100)', [], 'У вас нет активного кредита');
});

/* ══════════════════════════════ 6. Вклады ═══════════════════════════════ */

section('6. Вклады');

let ivanDepositId;

await test('неподтверждённый (petr) не может открыть вклад', async () => {
  await expectRpcError(UID.petr, 'open_deposit(500)', [], 'Вклады доступны только после подтверждения статуса');
});

await test('минимум 100.00 D₽ проверяется на сервере', async () => {
  await expectRpcError(UID.ivan, 'open_deposit(99.99)', [], 'Минимальная сумма вклада');
});

await test('ivan открывает вклад 1 000.00 под 8%: сумма списывается с баланса', async () => {
  const before = await balance('ivan');
  const r = await rpc(UID.ivan, 'open_deposit(1000)');
  assert.equal(r.ok, true);
  assert.equal(Number(r.rate), 8);
  ivanDepositId = r.deposit_id;
  ivanBal = before - 1000;
  assert.equal(await balance('ivan'), round2(ivanBal));

  const dep = await one('select * from public.deposits where id = $1', [ivanDepositId]);
  assert.equal(Number(dep.principal), 1000);
  assert.equal(Number(dep.body), 1000);
  assert.equal(Number(dep.rate), 8);
  assert.equal(dep.status, 'active');
  const tx = await one("select * from public.transactions where from_id = 1 and kind = 'deposit_open' order by id desc limit 1");
  assert.equal(tx.to_id, null);
  assert.equal(Number(tx.amount), 1000);
});

await test('вклад больше баланса открыть нельзя', async () => {
  const tooMuch = (await balance('ivan') + 1).toFixed(2);
  await expectRpcError(UID.ivan, 'open_deposit($1)', [tooMuch], 'Недостаточно средств');
});

await test('чужой вклад закрыть нельзя', async () => {
  await expectRpcError(UID.maria, 'close_deposit($1)', [ivanDepositId], 'Вклад не найден');
});

await test('закрытие вклада возвращает тело и проценты; повторное закрытие отклоняется', async () => {
  const before = await balance('ivan');
  const r = await rpc(UID.ivan, 'close_deposit($1)', [ivanDepositId]);
  assert.equal(r.ok, true);
  assert.equal(Number(r.amount), 1000);
  assert.equal(Number(r.interest), 0);
  ivanBal = before + 1000;
  assert.equal(await balance('ivan'), round2(ivanBal));

  const dep = await one('select * from public.deposits where id = $1', [ivanDepositId]);
  assert.equal(dep.status, 'closed');
  assert.ok(dep.closed_at);

  await expectRpcError(UID.ivan, 'close_deposit($1)', [ivanDepositId], 'Вклад уже закрыт');
});

/* ═════════════════════════ 7. Админ-функции и ставки ════════════════════ */

section('7. Админ-функции, роли и ставки');

await test('обычный пользователь не может вызывать админ-функции', async () => {
  await expectRpcError(UID.ivan, "admin_credit(2, 1000, 'взлом')", [], 'Недостаточно прав');
  await expectRpcError(UID.ivan, "admin_set_status(2, 'гражданин')", [], 'Недостаточно прав');
  await expectRpcError(UID.ivan, 'admin_set_rates(1, 99)', [], 'Недостаточно прав');
  await expectRpcError(UID.ivan, 'admin_delete_user(2)', [], 'Недостаточно прав');
  await expectRpcError(UID.maria, "admin_credit(3, 1000, null)", [], 'Недостаточно прав');
  await expectRpcError(UID.petr, "admin_credit(1, 1000, null)", [], 'Недостаточно прав');
});

await test('админ не может сменить статус самому себе', async () => {
  await expectRpcError(UID.admin, "admin_set_status(0, 'иностранец')", [], 'Нельзя изменить статус самому себе');
  const self = await one("select status from public.profiles where id = 0");
  assert.equal(self.status, 'гражданин');
});

await test('админ подтверждает petr: статус «гражданин»', async () => {
  const r = await rpc(UID.admin, "admin_set_status(2, 'гражданин')");
  assert.equal(r.ok, true);
  assert.equal(r.status, 'гражданин');
  assert.equal((await one('select status from public.profiles where id = 2')).status, 'гражданин');
});

await test('недопустимый статус отклоняется', async () => {
  await expectRpcError(UID.admin, "admin_set_status(2, 'суперюзер')", [], 'Недопустимый статус');
});

await test('админ меняет ставки: кредиты 25%, вклады 10%', async () => {
  const r = await rpc(UID.admin, 'admin_set_rates(25, 10)');
  assert.equal(r.ok, true);
  const s = await one('select loan_rate, deposit_rate from public.settings where id = 1');
  assert.equal(Number(s.loan_rate), 25);
  assert.equal(Number(s.deposit_rate), 10);
});

await test('ставки вне диапазона 0–100 отклоняются', async () => {
  await expectRpcError(UID.admin, 'admin_set_rates(-1, 10)', [], 'Ставка по кредитам');
  await expectRpcError(UID.admin, 'admin_set_rates(10, 101)', [], 'Ставка по вкладам');
});

await test('админ начисляет petr 500.50 D₽: баланс растёт, операция admin_credit', async () => {
  const before = await balance('petr');
  const r = await rpc(UID.admin, "admin_credit(2, 500.50, 'бонус')");
  assert.equal(r.ok, true);
  assert.equal(Number(r.amount), 500.5);
  petrBal = before + 500.5;
  assert.equal(await balance('petr'), round2(petrBal));

  const tx = await one('select * from public.transactions where id = $1', [r.transaction_id]);
  assert.equal(tx.kind, 'admin_credit');
  assert.equal(Number(tx.from_id), 0);
  assert.equal(Number(tx.to_id), 2);
  assert.equal(tx.comment, 'бонус');
});

await test('админ не может начислить отрицательную сумму или несуществующему пользователю', async () => {
  await expectRpcError(UID.admin, "admin_credit(2, -5, null)", [], 'Сумма начисления должна быть больше нуля');
  await expectRpcError(UID.admin, "admin_credit(9999, 100, null)", [], 'Пользователь не найден');
});

await test('maria получает статус «иностранец» и 2 000.00 D₽ от админа', async () => {
  await rpc(UID.admin, "admin_set_status(3, 'иностранец')");
  assert.equal((await one('select status from public.profiles where id = 3')).status, 'иностранец');
  const r = await rpc(UID.admin, "admin_credit(3, 2000, 'старт')");
  assert.equal(r.ok, true);
  petrBal = await balance('petr'); // без изменений
  assert.equal(await balance('maria'), 2000);
});

await test('подтверждённый petr берёт кредит 1 000.00 по текущей ставке 25%', async () => {
  const before = await balance('petr');
  const r = await rpc(UID.petr, 'take_loan(1000)');
  assert.equal(r.ok, true);
  assert.equal(Number(r.rate), 25);
  petrBal = before + 1000;
  assert.equal(await balance('petr'), round2(petrBal));
  const loan = await one('select * from public.loans where id = $1', [r.loan_id]);
  assert.equal(Number(loan.rate), 25);
  assert.equal(Number(loan.debt), 1000);
});

let mariaDepositId;

await test('иностранец maria открывает вклад 1 000.00 по ставке 10%', async () => {
  const r = await rpc(UID.maria, 'open_deposit(1000)');
  assert.equal(r.ok, true);
  assert.equal(Number(r.rate), 10);
  mariaDepositId = r.deposit_id;
  assert.equal(await balance('maria'), 1000);
  const dep = await one('select * from public.deposits where id = $1', [mariaDepositId]);
  assert.equal(Number(dep.rate), 10);
  assert.equal(Number(dep.body), 1000);
});

await test('изменение ставок не влияет на уже выданные кредиты и открытые вклады', async () => {
  await rpc(UID.admin, 'admin_set_rates(30, 12)');
  const loan = await one("select rate from public.loans where profile_id = 2 and status = 'active'");
  const dep = await one('select rate from public.deposits where id = $1', [mariaDepositId]);
  assert.equal(Number(loan.rate), 25);
  assert.equal(Number(dep.rate), 10);
  const s = await one('select loan_rate, deposit_rate from public.settings where id = 1');
  assert.equal(Number(s.loan_rate), 30);
  assert.equal(Number(s.deposit_rate), 12);
  petrBal = await balance('petr');
});

/* ═══════════════════════ 8. Ежедневное начисление процентов ══════════════ */

section('8. Начисление процентов accrue_daily()');

const todayUtc = (await one("select (now() at time zone 'utc')::date::text as d")).d;

await test('первый запуск за день начисляет проценты по кредиту и вкладу и ставит last_accrual_date', async () => {
  const r = await rpc(null, 'accrue_daily()', [], 'service_role');
  assert.equal(r.accrued, true);
  assert.equal(r.date, todayUtc);
  assert.equal(r.loans, 1);

  const loan = await one("select debt from public.loans where status = 'active'");
  assert.equal(Number(loan.debt), 1000.68); // 1000 + 1000*25/100/365 = 1000.6849 → 1000.68

  const dep = await one('select body from public.deposits where id = $1', [mariaDepositId]);
  assert.equal(Number(dep.body), 1000.27); // 1000 + 1000*10/100/365 = 1000.2739 → 1000.27

  const s = await one('select last_accrual_date::text as d from public.settings where id = 1');
  assert.equal(s.d, todayUtc);
});

await test('начисление процентов по вкладу попадает в историю как deposit_interest', async () => {
  const tx = await one("select * from public.transactions where kind = 'deposit_interest' and to_id = 3");
  assert.ok(tx, 'нет операции deposit_interest');
  assert.equal(tx.from_id, null);
  assert.equal(Number(tx.amount), 0.27);
  assert.equal(Number(tx.to_id), 3);
});

await test('повторный запуск в тот же день ничего не начисляет (защита от дублей)', async () => {
  const r = await rpc(null, 'accrue_daily()', [], 'service_role');
  assert.equal(r.accrued, false);
  assert.equal(Number((await one("select debt from public.loans where status = 'active'")).debt), 1000.68);
  assert.equal(Number((await one('select body from public.deposits where id = $1', [mariaDepositId])).body), 1000.27);
  const count = await one("select count(*)::int as c from public.transactions where kind = 'deposit_interest'");
  assert.equal(count.c, 1);
  // Клиент не может запустить начисление даже в обход cron.
  await expectRpcError(UID.admin, 'accrue_daily()', [], /permission denied/i);
});

await test('начисление за новый день (last_accrual_date = вчера) проходит один раз, второй — нет', async () => {
  await q("update public.settings set last_accrual_date = (now() at time zone 'utc')::date - 1 where id = 1");
  const first = await rpc(null, 'accrue_daily()', [], 'service_role');
  assert.equal(first.accrued, true);
  const loan = await one("select debt from public.loans where status = 'active'");
  assert.equal(Number(loan.debt), 1001.37); // 1000.68 + 0.6854 → 0.69
  const dep = await one('select body from public.deposits where id = $1', [mariaDepositId]);
  assert.equal(Number(dep.body), 1000.54); // 1000.27 + 0.2740 → 0.27

  const second = await rpc(null, 'accrue_daily()', [], 'service_role');
  assert.equal(second.accrued, false);
  assert.equal(Number((await one("select debt from public.loans where status = 'active'")).debt), 1001.37);
});

await test('закрытие вклада с процентами: maria получает 1 000.54 D₽ (тело + 0.54 процентов)', async () => {
  const before = await balance('maria');
  const r = await rpc(UID.maria, 'close_deposit($1)', [mariaDepositId]);
  assert.equal(Number(r.amount), 1000.54);
  assert.equal(Number(r.interest), 0.54);
  assert.equal(await balance('maria'), round2(before + 1000.54));
});

/* ═══════════════════════════ 9. Лента операций ══════════════════════════ */

section('9. Лента операций my_transactions()');

await test('ivan получает только свои операции с именами сторон и total_count', async () => {
  const res = await runAs(UID.ivan, 'select * from public.my_transactions(null, 100, 0)');
  const totalOwn = await one('select count(*)::int as c from public.transactions where from_id = 1 or to_id = 1');
  assert.equal(res.rows.length, totalOwn.c);
  assert.equal(Number(res.rows[0].total_count), totalOwn.c);
  for (const row of res.rows) {
    assert.ok(Number(row.from_id) === 1 || Number(row.to_id) === 1);
  }
  const incoming = res.rows.find((row) => row.kind === 'transfer' && Number(row.from_id) === 2 && Number(row.to_id) === 1);
  assert.ok(incoming, 'нет входящего перевода от petr');
  assert.equal(incoming.from_login, 'petr');
  assert.equal(incoming.from_name, 'Пётр Сидоров');
  assert.equal(incoming.to_login, 'ivan');
});

await test('фильтр по типу: только loan_out', async () => {
  const res = await runAs(UID.ivan, "select * from public.my_transactions('loan_out', 10, 0)");
  assert.ok(res.rows.length >= 1);
  for (const row of res.rows) assert.equal(row.kind, 'loan_out');
});

await test('пагинация: limit/offset и корректный total_count', async () => {
  const full = await runAs(UID.ivan, 'select id from public.my_transactions(null, 100, 0)');
  const page = await runAs(UID.ivan, 'select id, total_count from public.my_transactions(null, 2, 2)');
  assert.equal(page.rows.length, 2);
  assert.equal(Number(page.rows[0].total_count), full.rows.length);
  assert.deepEqual(
    page.rows.map((r) => Number(r.id)),
    full.rows.slice(2, 4).map((r) => Number(r.id)),
  );
});

await test('сортировка: новые операции первыми', async () => {
  const res = await runAs(UID.ivan, 'select id, created_at from public.my_transactions(null, 50, 0)');
  for (let i = 1; i < res.rows.length; i += 1) {
    assert.ok(new Date(res.rows[i - 1].created_at) >= new Date(res.rows[i].created_at));
  }
});

await test('maria не видит операции ivan; админ в my_transactions видит только свои', async () => {
  const mariaRes = await runAs(UID.maria, 'select * from public.my_transactions(null, 100, 0)');
  for (const row of mariaRes.rows) {
    assert.ok(Number(row.from_id) === 3 || Number(row.to_id) === 3);
  }
  const adminRes = await runAs(UID.admin, 'select * from public.my_transactions(null, 100, 0)');
  for (const row of adminRes.rows) {
    assert.ok(Number(row.from_id) === 0 || Number(row.to_id) === 0);
  }
  await expectAsError(null, 'select * from public.my_transactions()', [], /permission denied/i, 'anon');
});

/* ═════════════════════════ 10. Удаление пользователей ═══════════════════ */

section('10. Удаление пользователей администратором');

await test('нельзя удалить самого себя и нельзя удалять не-админу', async () => {
  await expectRpcError(UID.admin, 'admin_delete_user(0)', [], 'Нельзя удалить самого себя');
  await expectRpcError(UID.ivan, 'admin_delete_user(2)', [], 'Недостаточно прав');
});

await test('админ удаляет petr: профиль, auth-аккаунт, кредиты и вклады исчезают', async () => {
  const r = await rpc(UID.admin, 'admin_delete_user(2)');
  assert.equal(r.ok, true);
  assert.equal(r.login, 'petr');

  assert.equal((await one('select count(*)::int as c from public.profiles where id = 2')).c, 0);
  assert.equal((await one("select count(*)::int as c from auth.users where email = 'petr@bank.local'")).c, 0);
  assert.equal((await one('select count(*)::int as c from public.loans where profile_id = 2')).c, 0);
  assert.equal((await one('select count(*)::int as c from public.deposits where profile_id = 2')).c, 0);
});

await test('операции удалённого пользователя остаются в истории без привязки к нему', async () => {
  assert.equal((await one('select count(*)::int as c from public.transactions where from_id = 2 or to_id = 2')).c, 0);
  const orphanIncoming = await one("select count(*)::int as c from public.transactions where from_id = 1 and to_id is null and kind = 'transfer'");
  assert.ok(orphanIncoming.c > 0, 'переводы ivan удалённому пользователю должны сохраниться');
  const feed = await runAs(UID.ivan, 'select * from public.my_transactions(null, 100, 0)');
  assert.ok(feed.rows.length > 0);
});

await test('повторное удаление несуществующего пользователя отклоняется', async () => {
  await expectRpcError(UID.admin, 'admin_delete_user(2)', [], 'Пользователь не найден');
});

await test('после удаления id новых пользователей продолжают последовательность', async () => {
  const uid = await createAuthUser('newbie@bank.local', { login: 'newbie', full_name: 'Новый Клиент' });
  const profile = await one('select id, status from public.profiles where auth_user_id = $1', [uid]);
  assert.equal(Number(profile.id), 5);
  assert.equal(profile.status, 'неподтверждённый');
});

/* ═══════════════ 11. Числовые логины в автоопределении получателя ═════════ */

section('11. Получатель-логин из одних цифр');

let numericUid;
let longLoginUid;

await test('логины из цифр (5 и 16 знаков) регистрируются и получают id 6 и 7', async () => {
  numericUid = await createAuthUser('55555@bank.local', { login: '55555', full_name: 'Логин Из Цифр' });
  longLoginUid = await createAuthUser('1234567890123456@bank.local', {
    login: '1234567890123456',
    full_name: 'Длинный Цифровой Логин',
  });
  const a = await one('select id, login::text as login from public.profiles where auth_user_id = $1', [numericUid]);
  const b = await one('select id, login::text as login from public.profiles where auth_user_id = $1', [longLoginUid]);
  assert.equal(Number(a.id), 6);
  assert.equal(a.login, '55555');
  assert.equal(Number(b.id), 7);
  assert.equal(b.login, '1234567890123456');
  await rpc(UID.admin, "admin_credit(6, 300, null)");
  await rpc(UID.admin, "admin_credit(7, 200, null)");
});

await test('перевод «55555»: такого ID нет — число трактуется как логин', async () => {
  const r = await rpc(UID.ivan, "transfer('55555', 10, null)");
  assert.equal(r.to_login, '55555');
  assert.equal(await balance('55555'), 310);
});

await test('перевод «1234567890123456»: карты нет — 16 цифр трактуются как логин', async () => {
  const r = await rpc(UID.ivan, "transfer('1234567890123456', 20, null)");
  assert.equal(r.to_login, '1234567890123456');
  assert.equal(await balance('1234567890123456'), 220);
});

await test('если число совпадает с существующим ID, приоритет у ID', async () => {
  const r = await rpc(UID.ivan, "transfer('7', 5, null)");
  assert.equal(r.to_login, '1234567890123456');
  assert.equal(await balance('1234567890123456'), 225);
});

/* ══════════════════════════════ Итоги ═══════════════════════════════════ */

console.log(`\n${'─'.repeat(56)}`);
if (failures.length === 0) {
  console.log(`Все проверки пройдены: ${passed} ✓`);
} else {
  console.log(`Пройдено: ${passed}, провалено: ${failures.length}`);
  for (const { name, error } of failures) {
    console.log(`\n✗ ${name}\n${error?.stack ?? error}`);
  }
}

await client.end();
await pg.stop();
process.exitCode = failures.length === 0 ? 0 : 1;
