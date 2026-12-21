-- =============================================================================
-- Димс-Банк · 04 · Ежедневное начисление процентов через pg_cron (00:05 UTC)
--   * начисление идемпотентно: accrue_daily() проверяет settings.last_accrual_date;
--   * если pg_cron недоступен (локальный Postgres без расширения), миграция
--     не падает — задание нужно создать вручную (см. README).
-- =============================================================================

do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      create extension pg_cron;
    exception when others then
      raise notice 'pg_cron не установлен автоматически: %. Включите его в Supabase Dashboard → Database → Extensions.', sqlerrm;
    end;
  end if;
end;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    -- cron.schedule с тем же именем перезаписывает существующее задание.
    perform cron.schedule(
      'dims-accrue-daily',
      '5 0 * * *',
      'select public.accrue_daily();'
    );
    raise notice 'Задание pg_cron dims-accrue-daily создано: 00:05 UTC ежедневно.';
  else
    raise notice 'pg_cron недоступен. Создайте задание вручную после включения расширения.';
  end if;
exception when others then
  raise notice 'Не удалось создать задание pg_cron: %', sqlerrm;
end;
$$;
