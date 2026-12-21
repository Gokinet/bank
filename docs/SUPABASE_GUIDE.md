# Supabase: подробный практический гайд для «Димс Банк»

Этот гайд описывает, как устроен Supabase, как его настроить под «Димс Банк» с нуля и как безопасно эксплуатировать проект. Всё, что касается конкретных файлов и экранов, привязано к этому репозиторию.

> Актуальность тарифов, лимитов и названий разделов Dashboard проверена по официальной документации Supabase в декабре 2026 года. Интерфейс Supabase периодически меняется — если пункт меню называется иначе, ищите его по смыслу.

---

## Содержание

1. [Что такое Supabase и что использует проект](#1-что-такое-supabase-и-что-использует-проект)
2. [Тарифы, лимиты и что важно знать заранее](#2-тарифы-лимиты-и-что-важно-знать-заранее)
3. [Создание проекта](#3-создание-проекта)
4. [Ключи и их безопасность](#4-ключи-и-их-безопасность)
5. [Переменные окружения и подключение приложения](#5-переменные-окружения-и-подключение-приложения)
6. [Миграции: применение схемы и RPC](#6-миграции-применение-схемы-и-rpc)
7. [Тестовые данные (seed)](#7-тестовые-данные-seed)
8. [Аутентификация: как устроена и что включить/выключить](#8-аутентификация-как-устроена-и-что-включитьвыключить)
9. [RLS, права и RPC: модель безопасности](#9-rls-права-и-rpc-модель-безопасности)
10. [pg_cron: ежедневное начисление процентов](#10-pg_cron-ежедневное-начисление-процентов)
11. [Локальная разработка и Supabase CLI](#11-локальная-разработка-и-supabase-cli)
12. [Деплой на Vercel](#12-деплой-на-vercel)
13. [Эксплуатация и безопасность](#13-эксплуатация-и-безопасность)
14. [Частые проблемы и решения](#14-частые-проблемы-и-решения)
15. [Чек-лист запуска](#15-чек-лист-запуска)
16. [Полезные ссылки](#16-полезные-ссылки)

---

## 1. Что такое Supabase и что использует проект

**Supabase** — это облачная платформа поверх обычного PostgreSQL. Она даёт управляемую базу данных и набор сервисов вокруг неё: аутентификацию, автоматический REST API, безопасность на уровне строк (RLS), планировщик задач и другое.

| Компонент | Что делает | Используется в «Димс Банк» |
| --- | --- | --- |
| **PostgreSQL** | Таблицы, ограничения, триггеры, функции, транзакции | Да, всё ядро банка |
| **Auth (GoTrue)** | Регистрация и вход, выдача JWT, таблицы `auth.users` / `auth.identities` | Да: email + пароль, где email = `<login>@bank.local` |
| **Data API (PostgREST)** | Автоматический REST API над схемой `public` | Да: чтение данных и вызов функций |
| **RPC** | SQL-функции, вызываемые из клиента как `supabase.rpc(...)` | Да: **все** изменения балансов, кредиты, вклады, админ-действия |
| **RLS** | Построчная фильтрация строк для ролей `anon` / `authenticated` | Да: пользователь видит только своё, админ — всё |
| **Cron (`pg_cron`)** | Расписание SQL-задач внутри БД | Да: ежедневное начисление процентов в 00:05 UTC |
| **Storage, Realtime, Edge Functions** | Файлы, подписки на изменения, Deno-функции | Нет (не нужны для этой демо-версии) |

### Как проходит запрос

```text
Браузер
  │  (cookie с сессией Supabase)
  ▼
Next.js на сервере (Server Component / Server Action / middleware)
  │  @supabase/ssr: читает cookie, обновляет сессию
  ▼
PostgREST (https://<ref>.supabase.co/rest/v1/...)
  │  apikey: publishable/anon-ключ
  │  Authorization: Bearer <JWT пользователя>
  ▼
PostgreSQL
  ├─ SELECT  → проверяются GRANT + RLS-политики
  └─ RPC     → SECURITY DEFINER функция сама проверяет auth.uid()
               и роль, затем меняет данные
```

Важно понимать разделение:

- **`apikey` (publishable/anon-ключ)** — просто идентификатор проекта. Он публичен и сам по себе ничего не разрешает.
- **JWT пользователя** — кто именно выполняет запрос. Внутри SQL доступен как `auth.uid()` (UUID из `auth.users`).
- **RLS и права** — что именно этому пользователю можно читать и какие функции вызывать.

---

## 2. Тарифы, лимиты и что важно знать заранее

| | **Free** | **Pro** |
| --- | --- | --- |
| Цена | `$0` | от `$25/мес` за организацию + вычислительные ресурсы проекта |
| Проектов в организации | до 2 | без такого ограничения |
| База данных | 500 MB | больше, зависит от плана |
| Пауза при неактивности | **проект усыпляется после 7 дней без активности** | не усыпляется |
| Резервные копии | автоматических ежедневных нет — делайте дампы сами | ежедневные, доступны за 7 дней (Team — 14, Enterprise — 30) |
| API-запросы | без ограничения по количеству (есть rate limits) | без ограничения по количеству |

Что из этого важно для демо:

- **Бесплатный проект могут «поставить на паузу»**, если неделю не было активности. Это не потеря данных: проект восстанавливается из Dashboard, но займёт некоторое время. Для демо это допустимо; для продакшена — Pro.
- **На Free нет автоматических бэкапов.** Если данные нужны — периодически делайте дамп (`supabase db dump` или Dashboard).
- **На Pro** в стоимость входит `$10` compute-кредитов — этого хватает на один проект на инстансе Micro; при нескольких проектах compute оплачивается отдельно.
- Точные актуальные лимиты (MAU, egress, размер БД и т. д.) смотрите на [supabase.com/pricing](https://supabase.com/pricing).

---

## 3. Создание проекта

1. Войдите в [Supabase Dashboard](https://supabase.com/dashboard) и создайте организацию (если её ещё нет).
2. Нажмите **New project**.
3. Укажите:
   - **Name**: например `dims-bank`;
   - **Database Password**: сгенерируйте и сохраните в менеджере паролей (понадобится для CLI/прямых подключений);
   - **Region**: ближайший к пользователям и к Vercel, например `eu-central-1` (Франкфурт);
   - **Plan**: Free для демо.
4. Дождитесь, пока проект перейдёт в статус активного (обычно 1–2 минуты).
5. `Project ref` — это идентификатор из URL Dashboard (`https://supabase.com/dashboard/project/<project-ref>`) и из адреса API (`https://<project-ref>.supabase.co`).

---

## 4. Ключи и их безопасность

Откройте **Connect** (кнопка в шапке проекта) или **Project Settings → API** (в старых версиях интерфейса — **API Keys**).

| Что это | Новое название | Старое название | Куда |
| --- | --- | --- | --- |
| Адрес API | Project URL / API URL | — | `NEXT_PUBLIC_SUPABASE_URL` |
| Публичный ключ | **Publishable key** (`sb_publishable_...`) | `anon public` (JWT) | `NEXT_PUBLIC_SUPABASE_ANON_KEY` |
| Секретный ключ | **Secret key** (`sb_secret_...`) | `service_role` (JWT) | Только серверные скрипты. **Приложению не нужен** |

### Что нужно знать про ключи

- **Publishable/anon-ключ безопасно отдавать в браузер** — при условии, что RLS и права настроены (в этом проекте они настроены и проверяются тестами). Он не даёт обходить RLS.
- **Secret/service_role-ключ обходит RLS** и даёт полный доступ к данным. Никогда не добавляйте его в переменные с префиксом `NEXT_PUBLIC_`, в клиентский код, в репозиторий или в TWA. В «Димс Банк» он не используется: всё, что нужно приложению, доступно через RPC под JWT пользователя.
- Supabase объявил, что **legacy-ключи `anon` и `service_role` выводятся из обращения в начале 2027 года**; новые проекты получают publishable/secret-ключи. Актуальная версия `@supabase/supabase-js` в проекте (2.x) поддерживает оба варианта. Если у вас publishable-ключ — просто вставьте его в `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- **Если ключ утёк**: publishable-ключ сам по себе не секрет, но при подозрении на злоупотребления его можно отозвать/пересоздать в Dashboard → API Keys; секретный ключ нужно немедленно отозвать и пересоздать. Смена JWT-секрета (для legacy-ключей) инвалидирует все сессии.
- **Пароль базы данных** и **personal access token** для CLI — тоже секреты; не коммитьте их.

---

## 5. Переменные окружения и подключение приложения

Скопируйте шаблон и заполните значения:

```bash
cp .env.example .env.local
```

```env
# Обязательные
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_...   # или legacy anon public key

# Необязательная: публичный адрес приложения для абсолютных ссылок в метаданных
# NEXT_PUBLIC_SITE_URL=https://dims-bank.vercel.app
```

| Переменная | Обязательна | Откуда взять |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | да | Connect / Project Settings → API → Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | да | Publishable key (или legacy `anon public`) |
| `NEXT_PUBLIC_SITE_URL` | нет | Ваш домен (Vercel подставляет свой автоматически) |
| `SUPABASE_SERVICE_ROLE_KEY` | нет | Не нужна приложению; закомментирована в `.env.example` |

Как это используется в коде:

- `src/lib/supabase/config.ts` — читает и проверяет `NEXT_PUBLIC_SUPABASE_URL` и `NEXT_PUBLIC_SUPABASE_ANON_KEY`;
- `src/lib/supabase/server.ts` — создаёт серверный клиент через `@supabase/ssr` (сессия в cookie);
- `src/lib/supabase/middleware.ts` и `src/middleware.ts` — обновляют сессию и защищают маршруты;
- `src/app/actions/*.ts` — Server Actions вызывают `.from(...).select(...)` и `.rpc(...)` от имени пользователя.

Если переменные не заданы, страницы приложения покажут понятную ошибку с подсказкой. После изменения `.env.local` перезапустите `npm run dev`; на Vercel переменные окружения применяются только к **новым** деплоям (после добавления нажмите **Redeploy**).

---

## 6. Миграции: применение схемы и RPC

Все изменения базы лежат в `supabase/migrations/` и применяются **строго по порядку имён**:

| Файл | Что делает |
| --- | --- |
| `20261221000100_schema.sql` | Расширения `citext`, `pgcrypto`; таблицы `profiles`, `transactions`, `loans`, `deposits`, `settings`; последовательности; триггер `handle_new_user` на `auth.users` |
| `20261221000200_rpc.sql` | Вспомогательные функции (`current_profile_id`, `is_admin`, `require_admin`) и RPC: `transfer`, `take_loan`, `repay_loan`, `open_deposit`, `close_deposit`, `admin_credit`, `admin_set_status`, `admin_set_rates`, `admin_delete_user`, `accrue_daily`; права на функции |
| `20261221000300_rls.sql` | RLS-политики только на `SELECT`; отзыв прав на запись у `anon`/`authenticated`; выдача `SELECT` для `authenticated` |
| `20261221000400_cron.sql` | Включает `pg_cron` (если возможно) и создаёт задание `dims-accrue-daily` на 00:05 UTC |
| `20261221000500_feed.sql` | Функция `my_transactions` — лента операций текущего пользователя с именами контрагентов, фильтром и пагинацией |

Все файлы написаны идемпотентно (`create ... if not exists`, `create or replace`, `drop ... if exists`), повторный запуск безопасен.

### Вариант A. SQL Editor в Dashboard (проще всего для первого запуска)

1. Откройте **SQL Editor → New query**.
2. Вставляйте содержимое каждого файла **целиком** и нажимайте **Run** в порядке от `000100` до `000500`.
3. Затем так же выполните `supabase/seed.sql` (см. следующий раздел).

> SQL Editor работает от имени роли `postgres`, которая обходит RLS. Это нормально для миграций и ручной проверки данных, но не используйте SQL Editor как «доказательство», что RLS настроена: проверять RLS нужно под ролью `authenticated` (см. раздел 9).

Если миграция `04_cron.sql` вывела notice о том, что `pg_cron` недоступен, — включите расширение вручную и создайте задание (раздел 10).

### Вариант B. Supabase CLI (удобно для команды и локальной разработки)

CLI требует **Docker Desktop** только для локального стека; для применения миграций к удалённому проекту Docker не нужен.

```bash
# установка как dev-зависимости (рекомендуется) или глобально
npm install supabase --save-dev
npx supabase --version

# вход и привязка удалённого проекта (спросит пароль БД)
npx supabase login
npx supabase link --project-ref <project-ref>

# посмотреть, какие миграции ещё не применены (локальные vs удалённые)
npx supabase migration list

# применить миграции к удалённой базе
npx supabase db push --dry-run   # предварительный просмотр
npx supabase db push
```

Для локального стека:

```bash
npx supabase start                 # поднять Postgres, Auth, PostgREST, Studio (нужен Docker)
npx supabase status                # API URL и ключи для .env.local
npx supabase db reset              # пересоздать локальную БД: миграции + seed.sql
npx supabase stop
```

- `supabase/config.toml` в репозитории используется **только локальным стеком** (в нём уже отключено подтверждение email и задана минимальная длина пароля 8). Настройки удалённого проекта задаются в Dashboard.
- `npx supabase db reset` **пересоздаёт базу**. Никогда не запускайте его с флагом `--linked` на рабочем проекте — это уничтожит данные. Для удалённой базы используйте только `db push` (или SQL Editor).
- Уже применённые к продакшену миграции не редактируйте — добавляйте новую миграцию. Для этого демо на этапе первичной настройки файлы можно править, если БД ещё не используется.

---

## 7. Тестовые данные (seed)

Выполните `supabase/seed.sql` в SQL Editor (или `npx supabase db reset` для локального стека — seed применится автоматически).

| Логин | Пароль | ID | Роль | Статус | Баланс |
| --- | --- | --- | --- | --- | --- |
| `admin` | `admin12345` | 0 | админ | гражданин | `100 000,00 D₽` |
| `ivan` | `ivan12345` | 1 | пользователь | гражданин | `5 000,00 D₽` |
| `petr` | `petr12345` | 2 | пользователь | неподтверждённый | `1 250,00 D₽` |

Как это работает:

- seed вставляет пользователей в `auth.users` и `auth.identities` (пароли — bcrypt через `extensions.crypt`), а профили создаются тем же триггером `handle_new_user`, что и при обычной регистрации;
- затем выставляются статусы, балансы и добавляются стартовые операции;
- повторный запуск не создаёт дублей.

Проверка:

```sql
select id, login::text, role, status, balance from public.profiles order by id;
```

Для боевого использования seed не запускайте (или смените пароли). Он нужен для демо и проверки.

---

## 8. Аутентификация: как устроена и что включить/выключить

### Как устроен вход и регистрация

- Пользователь вводит **логин** (3–20 символов: `a-z`, `0-9`, `_`) и пароль. Почта не запрашивается.
- Приложение превращает логин в технический email: `lower(login) + '@bank.local'` (функция `loginToEmail`).
- **Регистрация**: Server Action вызывает `supabase.auth.signUp({ email, password, options: { data: { login, full_name } } })`.
- GoTrue создаёт запись в `auth.users` и `auth.identities`, после чего срабатывает триггер `on_auth_user_created → public.handle_new_user()`:
  - для `admin@bank.local` выдаёт `id = 0`, роль `админ`, статус `гражданин`;
  - для остальных проверяет, что логин не занят (под advisory-lock, до `nextval`, чтобы неудачная попытка не «съедала» ID), выдаёт следующий `id` из последовательности (начиная с 1), роль `пользователь`, статус `неподтверждённый`, генерирует уникальный 16-значный номер карты;
  - **роль и статус никогда не берутся из метаданных**, которые присылает клиент.
- **Вход**: `signInWithPassword({ email: loginToEmail(login), password })`. Любая ошибка учётных данных показывается нейтрально: «Неверный логин или пароль».
- После входа сессия хранится в cookie (через `@supabase/ssr`), middleware обновляет её при переходах.

### Настройки в Dashboard → Authentication

| Настройка | Значение для «Димс Банк» | Зачем |
| --- | --- | --- |
| **Providers → Email** | Включён | Основа входа по email/паролю |
| **Confirm email** | **OFF** (критично) | Иначе `signUp` не возвращает сессию, и войти сразу после регистрации нельзя; писем на `@bank.local` всё равно не существует |
| **Allow new users to sign up** | ON | Регистрация открыта |
| **Anonymous sign-ins** | OFF | Анонимные пользователи не нужны |
| **Prevent use of leaked passwords** | OFF для демо / ON для продакшена | С включённой защитой простые демо-пароли вроде `admin12345` могут быть отклонены при регистрации |
| **Minimum password length** | 8 | Совпадает с проверкой в приложении |
| **Site URL / Redirect URLs** | Для локальной разработки `http://localhost:3000`, для продакшена — домен Vercel | Сейчас письма и OAuth не используются, но адрес стоит указать корректно |
| **SMTP** | Не настраивается | Письма не отправляются |
| **Rate Limits** | По умолчанию | Приложение обрабатывает `429` понятным сообщением |

Если **Confirm email** всё же включён, приложение после регистрации покажет подсказку отключить его (см. `src/app/actions/auth.ts`). Дубликат логина/email обрабатывается понятными сообщениями «Этот логин уже занят» / «Не удалось создать аккаунт: возможно, логин уже занят».

### Важные детали триггера

- Функция `handle_new_user` объявлена `SECURITY DEFINER` с фиксированным `search_path = public` и отозвана у `public/anon/authenticated`.
- Проверка уникальности логина выполняется без учёта регистра (`citext` + `UNIQUE`), с предварительной проверкой и advisory-lock; уникальный индекс остаётся страховкой от гонок.
- Если триггер выбросил исключение, GoTrue возвращает общую ошибку `Database error saving new user` — приложение преобразует её в понятный текст.
- При попытке зарегистрировать уже существующий email Supabase может вернуть «пустого» пользователя без `identities` — приложение распознаёт этот случай.

Полезные запросы:

```sql
-- профили и привязка к auth.users
select p.id, p.login::text, p.full_name, p.role, p.status, p.balance, p.auth_user_id
from public.profiles p order by p.id;

-- пользователи Auth (email технический)
select id, email, created_at, last_sign_in_at from auth.users order by created_at;
```

---

## 9. RLS, права и RPC: модель безопасности

Главный принцип проекта: **клиент не пишет в таблицы напрямую никогда**. Любое изменение — только через `SECURITY DEFINER` RPC, которая сама проверяет пользователя и его роль.

### Что может читать `authenticated`

| Таблица | Политика `SELECT` | Запись через Data API |
| --- | --- | --- |
| `profiles` | Своя строка (`auth_user_id = auth.uid()`) или всё, если вызывающий — админ | Нет прав и нет политик |
| `transactions` | Где он отправитель или получатель (`from_id`/`to_id = current_profile_id()`) или всё для админа | Нет |
| `loans` | Свои (`profile_id = current_profile_id()`) или всё для админа | Нет |
| `deposits` | Свои или всё для админа | Нет |
| `settings` | Любой авторизованный | Нет (изменение — только через `admin_set_rates`) |

Дополнительно:

- RLS включена на всех пяти таблицах.
- У `anon` и `authenticated` отозваны **все** права на таблицы и последовательности, затем `authenticated` выдан только `SELECT` на таблицы. Прав `INSERT/UPDATE/DELETE` нет вообще, поэтому даже при ошибке в политике запись невозможна.
- У `anon` нет доступа к таблицам: неавторизованный клиент не прочитает ничего.
- `service_role` сохраняет полный доступ (используется только серверными задачами/вами, не приложением).

### RPC и права на функции

| Функция | Кто может вызвать | Назначение |
| --- | --- | --- |
| `transfer`, `take_loan`, `repay_loan`, `open_deposit`, `close_deposit` | `authenticated` | Операции пользователя; внутри проверяются `auth.uid()`, статус, суммы, лимиты, блокировки строк |
| `admin_credit`, `admin_set_status`, `admin_set_rates`, `admin_delete_user` | `authenticated` + проверка `require_admin()` | Админ-операции; не-админ получит «Недостаточно прав» |
| `my_transactions` | `authenticated` | Лента **только своих** операций с логинами/именами контрагентов |
| `accrue_daily` | `postgres` (владелец) и `service_role` | Ежедневное начисление; `anon`/`authenticated` выполнять не могут |
| `current_profile_id`, `is_admin` | `authenticated` | Вспомогательные для RLS |
| `require_admin` | никто из клиентов | Внутренняя проверка роли |
| `handle_new_user` | никто из клиентов | Триггер регистрации |

Почему админ-функции выданы роли `authenticated`, а не только «админу»? В PostgreSQL нельзя выдать `EXECUTE` «по роли в таблице»: Postgres различает только роли БД (`anon`, `authenticated`, `service_role`). Поэтому:

1. `EXECUTE` отозван у `public` и `anon` — неавторизованный вызвать функцию не может;
2. `EXECUTE` выдан `authenticated` — иначе JWT администратора тоже не прошёл бы проверку прав;
3. **внутри** каждой админ-функции вызывается `require_admin()`, которая смотрит `auth.uid()` → профиль → роль и выбрасывает исключение для всех, кроме администратора.

Дополнительные правила внутри RPC:

- у каждой `SECURITY DEFINER` функции зафиксирован `search_path = public`;
- `auth.uid()` — единственный источник личности; параметры клиента никогда не используются как «кто я»;
- строки балансов/кредитов/вкладов/настроек блокируются `FOR UPDATE`, чтобы исключить гонки и овердрафт;
- суммы — `numeric(14,2)`, округление half-up (`round(...)`), ограничения `CHECK` и уникальный частичный индекс «не более одного активного кредита»;
- админ не может изменить статус самому себе, удалить себя или другого администратора; при удалении пользователя его профиль, кредиты и вклады удаляются каскадом, а история операций сохраняется с `from_id`/`to_id = null`.

### Как проверить RLS самостоятельно

SQL Editor выполняет запросы как `postgres` и видит всё. Чтобы проверить ограничения, войдите в роль `authenticated` и подставьте JWT-claims. Сначала узнайте UUID нужного пользователя:

```sql
select login::text, auth_user_id from public.profiles where login in ('ivan', 'admin');
```

Затем выполните (подставьте UUID пользователя `ivan`):

```sql
begin;
select set_config('request.jwt.claim.sub', '<AUTH_USER_UUID_IVAN>', true);
select set_config('request.jwt.claims',
                  '{"sub":"<AUTH_USER_UUID_IVAN>","role":"authenticated"}', true);
set local role authenticated;

select auth.uid();
select id, login::text, balance from public.profiles order by id;   -- только ivan
select * from public.transactions limit 5;                          -- только его операции
update public.profiles set balance = 999999 where id = 1;           -- permission denied
select public.admin_credit(1, 100, null);                           -- «Недостаточно прав…»
rollback;
```

Если аналогично подставить UUID администратора, `profiles` и `transactions` вернут все строки, а `admin_credit` сработает. После `rollback` изменения откатятся (но лучше не проверять админ-функции на важных данных без необходимости).

Проверить, что RLS включена и политики на месте:

```sql
select relname, relrowsecurity
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and relkind = 'r'
order by relname;

select tablename, policyname, cmd, roles
from pg_policies where schemaname = 'public' order by tablename, policyname;
```

### Как проверяется вся логика без облака

В репозитории есть интеграционный тест `npm run test:db` (`scripts/db-test.mjs`). Он поднимает настоящий PostgreSQL 19 через `embedded-postgres` (Docker не нужен), создаёт окружение, похожее на Supabase (`auth.users`, `auth.uid()`, роли `anon`/`authenticated`/`service_role`), применяет все миграции и seed дважды и выполняет **80 проверок**: регистрация через триггер, RLS и запрет прямой записи, переводы, кредиты, вклады, админ-функции, начисление процентов и его идемпотентность, лента, удаление пользователей. Это быстрый способ убедиться, что SQL-часть корректна, до подключения к реальному Supabase.

---

## 10. pg_cron: ежедневное начисление процентов

Задание вызывает `public.accrue_daily()` **каждый день в 00:05 UTC** (03:05 МСК).

### Включение и создание задания

1. Dashboard → **Database → Extensions** → найдите `pg_cron` и включите (миграция `04_cron.sql` пытается сделать это сама, но на управляемом Supabase расширения обычно удобнее включать через Dashboard).
2. Выполните в SQL Editor (повторный запуск с тем же именем перезаписывает задание):

```sql
select cron.schedule(
  'dims-accrue-daily',
  '5 0 * * *',
  'select public.accrue_daily();'
);
```

3. Проверьте:

```sql
select jobid, jobname, schedule, command, active from cron.job;

select jobid, status, return_message, start_time
from cron.job_run_details
order by start_time desc
limit 5;
```

Удалить задание: `select cron.unschedule('dims-accrue-daily');`.

### Ручной запуск и проверка

```sql
select public.accrue_daily();
```

Ответ — `jsonb`, например `{"ok": true, "accrued": true, "date": "2026-12-21", "loans": 2, "deposits": 1}`. Повторный вызов в тот же день вернёт `"accrued": false` и ничего не изменит: дата последнего начисления хранится в `settings.last_accrual_date`, строка `settings` блокируется `for update`.

Чтобы повторно проверить начисление в демо, «сдвиньте» дату:

```sql
update public.settings set last_accrual_date = current_date - 1 where id = 1;
```

### Что и как начисляется

- **Кредит**: `debt += round(debt × rate / 100 / 365, 2)`.
- **Вклад**: `interest = round(body × rate / 100 / 365, 2)`, `body += interest`; на сумму процентов создаётся запись `deposit_interest` в истории. Это капитализация внутри вклада, а не зачисление на свободный баланс — тело и проценты вернутся при закрытии вклада.
- Используется ставка, зафиксированная в самом кредите/вкладе при оформлении, а не текущая ставка из `settings`.

### Права и нюансы

- `accrue_daily()` отозвана у `public`, `anon`, `authenticated` и выдана `service_role`. Задание `pg_cron` выполняет функцию от имени владельца (`postgres`), поэтому прав хватает.
- Время в `pg_cron` — **UTC**. `5 0 * * *` = 00:05 UTC = 03:05 по Москве.
- Не создавайте то же задание параллельно через Dashboard → Integrations → Cron и через SQL с другим именем — иначе начисление будет запускаться дважды (идемпотентность защитит от двойного начисления за день, но лишние запуски не нужны).
- Если задание не выполняется: проверьте, что расширение включено, задание `active = true`, а в `cron.job_run_details` нет ошибок прав/синтаксиса.

---

## 11. Локальная разработка и Supabase CLI

Есть три режима работы:

| Режим | Что нужно | Когда использовать |
| --- | --- | --- |
| **`npm run test:db`** | Только Node.js | Быстрая проверка SQL-логики и RLS после изменений (80 проверок) |
| **Локальный Supabase CLI** | Docker Desktop | Полноценная разработка без облака: `npx supabase start`, затем `npm run dev` с ключами из `npx supabase status` |
| **Удалённый проект Supabase** | Аккаунт Supabase | Демо, Vercel, TWA; локально — `npm run dev` с `.env.local` от удалённого проекта |

Типичный цикл разработки:

1. Меняете SQL в новой миграции `supabase/migrations/<timestamp>_name.sql`.
2. Проверяете `npm run test:db` (при необходимости дополняете `scripts/db-test.mjs`).
3. Применяете к нужной базе: локально `npx supabase db reset`, к удалённой — `npx supabase db push` (или вручную в SQL Editor).
4. Проверяете приложение: `npm run typecheck`, `npm run lint`, `npm run build`.

Для локального стека `supabase/config.toml` уже задаёт отключённое подтверждение email, минимальную длину пароля 8 и автозапуск seed при `db reset`. Не забудьте, что `supabase/.temp/` и `.branches/` — служебные файлы CLI, их не нужно коммитить.

---

## 12. Деплой на Vercel

1. Запушьте репозиторий в GitHub/GitLab/Bitbucket.
2. В Vercel: **Add New → Project** → импортируйте репозиторий. Framework определится как **Next.js**, команды по умолчанию подходят (`npm run build`, Node.js 20+).
3. **Settings → Environment Variables** — добавьте:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - при желании `NEXT_PUBLIC_SITE_URL=https://<ваш-домен>`
   для окружений Production / Preview / Development (для Preview можно завести отдельный Supabase-проект, чтобы не смешивать данные).
4. Нажмите **Deploy** (если переменные добавили после первого деплоя — **Redeploy**).
5. В Supabase Dashboard → **Authentication → URL Configuration** укажите **Site URL** = ваш продакшен-домен (и при необходимости добавьте его в Redirect URLs). Для текущего приложения это не обязательно, так как письма и OAuth не используются, но избавляет от сюрпризов при добавлении функций в будущем.
6. Для TWA: замените `package_name` и SHA-256 в `public/.well-known/assetlinks.json`, задеплойте заново и убедитесь, что `https://<домен>/.well-known/assetlinks.json` отдаётся с `Content-Type: application/json`.

Пара советов:

- Выбирайте регион Vercel и регион Supabase поближе друг к другу (например, Франкфурт) — меньше задержка на каждый запрос к БД.
- `NEXT_PUBLIC_*` «впекаются» в бандл на этапе сборки — после изменения этих переменных нужен новый деплой.
- Секретный ключ Supabase в Vercel не добавляйте.

---

## 13. Эксплуатация и безопасность

Короткий свод правил, чтобы демо оставалось безопасным и предсказуемым:

- **Никогда не раскрывайте secret/service_role-ключ** и не давайте ему префикс `NEXT_PUBLIC_`. В приложении он не нужен.
- **`.env.local` не коммитьте** (он в `.gitignore`). В репозитории — только `.env.example` с заглушками.
- **Seed — только для демо.** В реальном проекте не запускайте его и смените пароли администратора.
- **Любая новая таблица** в `public` должна получить: `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`, `REVOKE ALL ... FROM anon, authenticated`, необходимые `GRANT` (обычно только `SELECT`) и политики. Без RLS таблица в открытой схеме доступна через API.
- **Любая новая функция** должна иметь `SECURITY DEFINER` + `SET search_path = ...` (если она меняет данные), проверку `auth.uid()`/роли внутри и осознанные `REVOKE/GRANT`. Не оставляйте `EXECUTE` у `public`/`anon` по умолчанию.
- **Не редактируйте применённые миграции** — добавляйте новые.
- **Бэкапы**: на Free автоматических бэкапов нет — периодически делайте дамп (`supabase db dump`) или выгружайте данные через Dashboard. На Pro доступны ежедневные бэкапы за 7 дней.
- **Следите за Logs** (Dashboard → Logs: API, Postgres, Auth) — там видны ошибки RLS, неудачные входы и медленные запросы.
- **Rate Limits** в Authentication → Rate Limits оставьте разумными; приложение корректно показывает сообщение при `429`.
- **Free-проект может уснуть** после 7 дней без активности — для демо это нормально, для продакшена используйте Pro.
- Проверяйте SQL-изменения `npm run test:db` и не забывайте про `npm run typecheck`, `npm run lint`, `npm run build`.

---

## 14. Частые проблемы и решения

| Симптом | Причина | Решение |
| --- | --- | --- |
| «Не заданы `NEXT_PUBLIC_SUPABASE_URL` и/или `NEXT_PUBLIC_SUPABASE_ANON_KEY`» | Нет `.env.local` или переменные не подхватились | Создайте `.env.local` из `.env.example`, перезапустите `npm run dev`; на Vercel — добавьте переменные и сделайте Redeploy |
| `Invalid API key` / `Invalid URL` | Опечатка в URL или ключе, лишние кавычки/пробелы | Скопируйте значения из Connect / Project Settings → API заново |
| После регистрации нет входа, просит подтвердить email | В Auth включён **Confirm email** | Authentication → Providers → Email → Confirm email → **OFF** |
| `Database error saving new user` | Триггер `handle_new_user` бросил ошибку (например, логин занят) или миграции применены не полностью | Проверьте, что все 5 миграций выполнены по порядку; смотрите Logs → Postgres; приложение обычно показывает «возможно, логин уже занят» |
| «Не удалось создать аккаунт: возможно, логин уже занят» при свободном логине | Триггер не создан / старые миграции | Перепримените `20261221000100_schema.sql` (идемпотентна) |
| Регистрация отклоняется из-за пароля | Включена защита **Prevent use of leaked passwords**, а пароль простой (`admin12345`) | Отключите её для демо или используйте сложные пароли |
| Списки пустые, хотя данные есть | RLS-политики не применены или запрос идёт без JWT | Выполните `20261221000300_rls.sql`; убедитесь, что пользователь вошёл в систему |
| `permission denied for function ...` | Не применены гранты из `20261221000200_rpc.sql` или вызываете RPC как `anon` | Перепримените миграцию RPC; для пользовательских RPC нужен вход |
| `permission denied for table ...` при `UPDATE` | Так и должно быть: прямой доступ на запись отозван | Изменяйте данные только через RPC |
| `cron.job` пуст или задание не запускается | `pg_cron` не включён, задание не создано или неактивно | Включите расширение, создайте задание, проверьте `cron.job` и `cron.job_run_details` |
| `accrue_daily()` возвращает `accrued: false` | Сегодня уже начисляли | Это идемпотентность; для повторного теста сдвиньте `settings.last_accrual_date` на вчера |
| Проект Supabase «на паузе» | Free-план усыпляет проект после 7 дней неактивности | Восстановите проект в Dashboard (Restore) или перейдите на Pro |
| Сборка проходит, но локально страницы показывают ошибку env | Страницы динамические, проверка env происходит при запросе | Заполните `.env.local` — без него приложение намеренно показывает подсказку |

---

## 15. Чек-лист запуска

1. Создан проект Supabase (регион ближе к пользователям и Vercel).
2. Из Connect / Project Settings → API взяты **Project URL** и **publishable/anon key**.
3. Заполнен `.env.local` (или переменные Vercel); секретный ключ нигде не фигурирует.
4. В SQL Editor по порядку выполнены 5 файлов из `supabase/migrations/`.
5. Выполнен `supabase/seed.sql`, проверены три профиля (`admin` — 0, `ivan` — 1, `petr` — 2).
6. В Authentication: Email включён, **Confirm email OFF**, регистрация ON, анонимный вход OFF, при необходимости отключена защита утёкших паролей.
7. Включён `pg_cron` и создано задание `dims-accrue-daily` (`5 0 * * *`); ручной вызов `select public.accrue_daily();` работает.
8. `npm run typecheck`, `npm run lint`, `npm run build` и `npm run test:db` проходят.
9. Приложение задеплоено на Vercel, переменные окружения заданы для Production/Preview.
10. Для Android TWA: заменены `package_name` и SHA-256 в `assetlinks.json`, домен и `twa-manifest.json`; `https://<домен>/.well-known/assetlinks.json` доступен.

---

## 16. Полезные ссылки

- Supabase Dashboard: <https://supabase.com/dashboard>
- Документация: <https://supabase.com/docs>
- Тарифы и лимиты: <https://supabase.com/pricing>
- Row Level Security: <https://supabase.com/docs/guides/database/postgres/row-level-security>
- Ключи и миграция на новые API-ключи: <https://supabase.com/docs/guides/api/api-keys>, <https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys>
- Настройки Auth: <https://supabase.com/docs/guides/auth/general-configuration>
- Supabase Cron: <https://supabase.com/docs/guides/cron>
- Supabase CLI: <https://supabase.com/docs/guides/local-development/cli/getting-started>
- Бэкапы: <https://supabase.com/docs/guides/platform/backups>
- Пауза Free-проектов: <https://supabase.com/docs/guides/platform/project-pausing>
- Статус сервисов: <https://status.supabase.com>
