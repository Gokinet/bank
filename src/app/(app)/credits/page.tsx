import { CalendarDays, CheckCircle2, Landmark, Lock, Percent } from 'lucide-react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { RepayLoanButton, TakeLoanButton } from '@/components/loan-actions';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { formatDate, formatDims, formatRate } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import { LOAN_LIMIT, isVerified, type Loan, type Profile, type Settings } from '@/lib/types';

export const metadata: Metadata = {
  title: 'Кредиты',
};

function Progress({ value }: { value: number }) {
  const pct = Math.max(0, Math.min(100, value * 100));
  return (
    <div className="mt-4">
      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
        <span>Погашено от тела кредита</span>
        <span className="amount">{formatRate(pct)}</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/[0.06]">
        <div
          className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-300 transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default async function CreditsPage() {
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
      .from('loans')
      .select('*')
      .eq('profile_id', profile.id)
      .eq('status', 'active')
      .order('issued_at', { ascending: false })
      .limit(1),
    supabase
      .from('loans')
      .select('*')
      .eq('profile_id', profile.id)
      .eq('status', 'closed')
      .order('closed_at', { ascending: false })
      .limit(5),
    supabase.from('settings').select('*').eq('id', 1).maybeSingle(),
  ]);

  const activeLoan = ((activeData as Loan[] | null) ?? [])[0] ?? null;
  const closedLoans = (closedData as Loan[] | null) ?? [];
  const settings = settingsData as Settings | null;
  const loanRate = Number(settings?.loan_rate ?? 20);
  const verified = isVerified(profile.status);

  return (
    <div className="animate-fade-in">
      <PageHeader title="Кредиты" description="Один активный кредит. Ставка фиксируется в момент выдачи." />

      {!verified ? (
        /* Заглушка для неподтверждённых */
        <Card className="flex flex-col items-center px-6 py-10 text-center">
          <div className="mb-4 flex size-16 items-center justify-center rounded-3xl bg-white/[0.05] text-muted-foreground">
            <Lock className="size-7" />
          </div>
          <h2 className="text-lg font-semibold tracking-tight">Доступно после подтверждения</h2>
          <p className="mt-2 max-w-[300px] text-sm leading-relaxed text-muted-foreground">
            Кредиты открываются пользователям со статусом «гражданин» или «иностранец». Подтвердить статус может
            администратор банка.
          </p>
          <div className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
            Ваш статус: <StatusBadge status={profile.status} />
          </div>
        </Card>
      ) : activeLoan ? (
        /* Активный кредит */
        <Card className="overflow-hidden">
          <div className="p-5">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
                Кредит #{activeLoan.id}
              </p>
              <Badge variant="success" className="py-1">
                <span className="mr-0.5 inline-block size-1.5 rounded-full bg-emerald-300" />
                Активен
              </Badge>
            </div>

            <p className="mt-5 text-xs text-muted-foreground">Задолженность</p>
            <p className="amount mt-1.5 text-[34px] font-semibold leading-none tracking-tight text-foreground">
              {formatDims(activeLoan.debt)}
            </p>

            <Progress value={(Number(activeLoan.principal) - Number(activeLoan.debt)) / Number(activeLoan.principal)} />

            <dl className="mt-5 grid grid-cols-2 gap-2">
              <div className="surface-soft p-3">
                <dt className="flex items-center gap-1 text-[10.5px] uppercase tracking-wide text-muted-foreground">
                  <Percent className="size-3" /> Ставка
                </dt>
                <dd className="amount mt-1.5 text-sm font-semibold">{formatRate(activeLoan.rate)} годовых</dd>
              </div>
              <div className="surface-soft p-3">
                <dt className="flex items-center gap-1 text-[10.5px] uppercase tracking-wide text-muted-foreground">
                  <CalendarDays className="size-3" /> Дата выдачи
                </dt>
                <dd className="mt-1.5 text-sm font-semibold">{formatDate(activeLoan.issued_at)}</dd>
              </div>
            </dl>
            <div className="mt-2 flex items-center justify-between rounded-2xl border border-white/[0.05] bg-white/[0.02] px-3.5 py-2.5 text-sm">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <Landmark className="size-3.5" /> Тело кредита
              </span>
              <span className="amount font-semibold">{formatDims(activeLoan.principal)}</span>
            </div>
          </div>

          <div className="border-t border-white/[0.05] bg-white/[0.015] p-4">
            <RepayLoanButton loan={activeLoan} balance={Number(profile.balance)} />
            <p className="mt-3 text-center text-[11px] leading-relaxed text-muted-foreground">
              Частичное погашение разрешено. Проценты начисляются ежедневно на остаток долга.
            </p>
          </div>
        </Card>
      ) : (
        /* Предложение кредита */
        <Card className="relative overflow-hidden p-5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-20 -top-24 size-64 rounded-full bg-sky-500/15 blur-3xl"
          />
          <div className="relative">
            <p className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.16em] text-sky-300">
              <Landmark className="size-4" /> Кредит наличными
            </p>

            <div className="mt-4 flex items-end gap-2">
              <span className="amount text-[44px] font-semibold leading-none tracking-tight">{formatRate(loanRate)}</span>
              <span className="pb-1 text-sm text-muted-foreground">годовых</span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Димсы сразу зачисляются на баланс. Ставка фиксируется на момент выдачи и не меняется до погашения.
            </p>

            <ul className="mt-5 space-y-2.5 text-sm">
              {[
                `Сумма — до ${formatDims(LOAN_LIMIT)}`,
                'Не более одного активного кредита',
                'Частичное и досрочное погашение без комиссий',
                'Проценты начисляются ежедневно на остаток долга',
              ].map((text) => (
                <li key={text} className="flex items-start gap-2.5 text-foreground/85">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-300/80" />
                  <span>{text}</span>
                </li>
              ))}
            </ul>

            <div className="mt-6">
              <TakeLoanButton loanRate={loanRate} />
            </div>
          </div>
        </Card>
      )}

      {verified && closedLoans.length > 0 ? (
        <section className="mt-6">
          <h2 className="mb-2.5 px-1 text-[15px] font-semibold tracking-tight">Закрытые кредиты</h2>
          <Card className="divide-y divide-white/[0.05] px-4">
            {closedLoans.map((loan) => (
              <div key={loan.id} className="flex items-center gap-3 py-3.5">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/[0.1] text-emerald-300">
                  <CheckCircle2 className="size-[18px]" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">Кредит #{loan.id}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {formatRate(loan.rate)} · погашен {loan.closed_at ? formatDate(loan.closed_at) : '—'}
                  </p>
                </div>
                <div className="text-right">
                  <p className="amount text-sm font-semibold">{formatDims(loan.principal)}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">тело кредита</p>
                </div>
              </div>
            ))}
          </Card>
        </section>
      ) : null}
    </div>
  );
}
