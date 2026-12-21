import { CalendarDays, CheckCircle2, Info, Lock, Percent, PiggyBank, Sprout, TrendingUp } from 'lucide-react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { CloseDepositButton, OpenDepositButton } from '@/components/deposit-actions';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { formatDate, formatDims, formatRate } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import { DEPOSIT_MIN, isVerified, type Deposit, type Profile, type Settings } from '@/lib/types';

export const metadata: Metadata = {
  title: 'Вклады',
};

export default async function DepositsPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profileData } = await supabase.from('profiles').select('*').eq('auth_user_id', user.id).maybeSingle();
  const profile = profileData as Profile | null;
  if (!profile) redirect('/login');

  const [{ data: activeData }, { data: closedData }, { data: settingsData }] = await Promise.all([
    supabase
      .from('deposits')
      .select('*')
      .eq('profile_id', profile.id)
      .eq('status', 'active')
      .order('opened_at', { ascending: false }),
    supabase
      .from('deposits')
      .select('*')
      .eq('profile_id', profile.id)
      .eq('status', 'closed')
      .order('closed_at', { ascending: false })
      .limit(5),
    supabase.from('settings').select('*').eq('id', 1).maybeSingle(),
  ]);

  const activeDeposits = (activeData as Deposit[] | null) ?? [];
  const closedDeposits = (closedData as Deposit[] | null) ?? [];
  const settings = settingsData as Settings | null;
  const depositRate = Number(settings?.deposit_rate ?? 8);
  const verified = isVerified(profile.status);

  return (
    <div className="animate-fade-in">
      <PageHeader title="Вклады" description="Копите димсы: проценты начисляются каждый день и капитализируются." />

      {!verified ? (
        /* Заглушка для неподтверждённых */
        <Card className="flex flex-col items-center px-6 py-10 text-center">
          <div className="mb-4 flex size-16 items-center justify-center rounded-3xl bg-white/[0.05] text-muted-foreground">
            <Lock className="size-7" />
          </div>
          <h2 className="text-lg font-semibold tracking-tight">Доступно после подтверждения</h2>
          <p className="mt-2 max-w-[300px] text-sm leading-relaxed text-muted-foreground">
            Вклады открываются пользователям со статусом «гражданин» или «иностранец». Подтвердить статус может
            администратор банка.
          </p>
          <div className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
            Ваш статус: <StatusBadge status={profile.status} />
          </div>
        </Card>
      ) : (
        <>
          {/* Активные вклады */}
          {activeDeposits.length === 0 ? (
            <Card className="flex flex-col items-center px-6 py-8 text-center">
              <div className="mb-4 flex size-14 items-center justify-center rounded-3xl bg-gradient-to-br from-violet-400/20 to-violet-500/5 text-violet-300">
                <PiggyBank className="size-6" />
              </div>
              <h2 className="text-base font-semibold tracking-tight">У вас пока нет вкладов</h2>
              <p className="mt-1.5 max-w-[290px] text-sm leading-relaxed text-muted-foreground">
                Откройте вклад от {formatDims(DEPOSIT_MIN)} под {formatRate(depositRate)} годовых — проценты начнут
                начисляться уже сегодня.
              </p>
              <div className="mt-5 w-full">
                <OpenDepositButton balance={Number(profile.balance)} depositRate={depositRate} />
              </div>
            </Card>
          ) : (
            <div className="space-y-4">
              {activeDeposits.map((deposit) => {
                const principal = Number(deposit.principal);
                const body = Number(deposit.body);
                const interest = Math.max(body - principal, 0);
                const interestShare = principal > 0 ? (interest / principal) * 100 : 0;

                return (
                  <Card key={deposit.id} className="overflow-hidden">
                    <div className="p-5">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
                          Вклад #{deposit.id}
                        </p>
                        <Badge variant="success" className="py-1">
                          <span className="mr-0.5 inline-block size-1.5 rounded-full bg-emerald-300" />
                          Активен
                        </Badge>
                      </div>

                      <p className="mt-5 text-xs text-muted-foreground">Сумма вклада с процентами</p>
                      <p className="amount mt-1.5 text-[32px] font-semibold leading-none tracking-tight">
                        {formatDims(body)}
                      </p>

                      <div className="mt-4 flex items-center gap-2 rounded-2xl border border-emerald-400/15 bg-emerald-400/[0.06] px-3.5 py-2.5">
                        <TrendingUp className="size-4 shrink-0 text-emerald-300" />
                        <span className="text-xs text-emerald-100/80">Накопленные проценты</span>
                        <span className="amount ml-auto text-sm font-semibold text-emerald-300">
                          +{formatDims(interest)}
                        </span>
                      </div>

                      <dl className="mt-4 grid grid-cols-2 gap-2">
                        <div className="surface-soft p-3">
                          <dt className="text-[10.5px] uppercase tracking-wide text-muted-foreground">Тело вклада</dt>
                          <dd className="amount mt-1.5 text-sm font-semibold">{formatDims(principal)}</dd>
                        </div>
                        <div className="surface-soft p-3">
                          <dt className="flex items-center gap-1 text-[10.5px] uppercase tracking-wide text-muted-foreground">
                            <Percent className="size-3" /> Ставка
                          </dt>
                          <dd className="amount mt-1.5 text-sm font-semibold">{formatRate(deposit.rate)}</dd>
                        </div>
                        <div className="surface-soft col-span-2 flex items-center justify-between p-3">
                          <dt className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                            <CalendarDays className="size-3.5" /> Открыт {formatDate(deposit.opened_at)}
                          </dt>
                          <dd className="text-[11px] text-muted-foreground">
                            Доходность <span className="amount text-foreground/80">+{formatRate(interestShare)}</span>
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="border-t border-white/[0.05] bg-white/[0.015] p-4">
                      <CloseDepositButton deposit={deposit} />
                    </div>
                  </Card>
                );
              })}

              <Card className="p-5">
                <div className="flex items-start gap-3">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-400/20 to-violet-500/5 text-violet-300">
                    <Sprout className="size-[18px]" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold">Открыть ещё один вклад</h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      Ставка {formatRate(depositRate)} годовых, минимум {formatDims(DEPOSIT_MIN)}. Количество вкладов не
                      ограничено.
                    </p>
                  </div>
                </div>
                <div className="mt-4">
                  <OpenDepositButton balance={Number(profile.balance)} depositRate={depositRate} />
                </div>
              </Card>
            </div>
          )}
        </>
      )}

      {/* Как начисляются проценты */}
      <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-white/[0.05] bg-white/[0.02] px-4 py-3 text-xs leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0 text-sky-300/80" />
        <p>
          Проценты начисляются раз в сутки в 00:05 UTC по формуле: сумма вклада × ставка / 100 / 365. Начисленные
          проценты прибавляются к сумме вклада (капитализация) и выплачиваются при закрытии вместе с телом вклада.
        </p>
      </div>

      {/* Закрытые вклады */}
      {verified && closedDeposits.length > 0 ? (
        <section className="mt-6">
          <h2 className="mb-2.5 px-1 text-[15px] font-semibold tracking-tight">Закрытые вклады</h2>
          <Card className="divide-y divide-white/[0.05] px-4">
            {closedDeposits.map((deposit) => {
              const interest = Math.max(Number(deposit.body) - Number(deposit.principal), 0);
              return (
                <div key={deposit.id} className="flex items-center gap-3 py-3.5">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/[0.1] text-emerald-300">
                    <CheckCircle2 className="size-[18px]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">Вклад #{deposit.id}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {formatRate(deposit.rate)} · закрыт {deposit.closed_at ? formatDate(deposit.closed_at) : '—'}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="amount text-sm font-semibold">{formatDims(deposit.body)}</p>
                    <p className="amount mt-0.5 text-[11px] text-emerald-300/80">+{formatDims(interest)} процентов</p>
                  </div>
                </div>
              );
            })}
          </Card>
        </section>
      ) : null}
    </div>
  );
}
