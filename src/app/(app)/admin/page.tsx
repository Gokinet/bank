import { Landmark, PiggyBank, ReceiptText, ShieldCheck, Users, Wallet, type LucideIcon } from 'lucide-react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { AdminRatesForm } from '@/components/admin/admin-rates-form';
import { AdminUsers } from '@/components/admin/admin-users';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { formatDateTime, formatDims, formatRate } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import {
  KIND_LABELS,
  type Deposit,
  type Loan,
  type Profile,
  type Settings,
  type Transaction,
} from '@/lib/types';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Админ-панель',
};

interface StatCardProps {
  icon: LucideIcon;
  label: string;
  value: string;
  hint?: string;
  tone: string;
}

function StatCard({ icon: Icon, label, value, hint, tone }: StatCardProps) {
  return (
    <div className="surface min-w-0 p-4">
      <div className="flex items-center gap-2 text-[10.5px] font-medium uppercase tracking-wider text-muted-foreground">
        <span className={cn('flex size-7 shrink-0 items-center justify-center rounded-xl', tone)}>
          <Icon className="size-3.5" />
        </span>
        <span className="truncate">{label}</span>
      </div>
      <p className="amount mt-3 break-words text-[18px] font-semibold leading-tight tracking-tight">{value}</p>
      {hint ? <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export default async function AdminPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: meData } = await supabase.from('profiles').select('*').eq('auth_user_id', user.id).maybeSingle();
  const me = meData as Profile | null;
  if (!me) redirect('/login');

  // Доступ только для роли «админ». RLS и RPC всё равно проверят это повторно.
  if (me.role !== 'админ') {
    redirect('/');
  }

  const [{ data: profilesData }, { data: settingsData }, { data: loansData }, { data: depositsData }, { data: txData }] =
    await Promise.all([
      supabase.from('profiles').select('*').order('id', { ascending: true }),
      supabase.from('settings').select('*').eq('id', 1).maybeSingle(),
      supabase.from('loans').select('*').eq('status', 'active'),
      supabase.from('deposits').select('*').eq('status', 'active'),
      supabase
        .from('transactions')
        .select('*')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(15),
    ]);

  const profiles = (profilesData as Profile[] | null) ?? [];
  const settings = settingsData as Settings | null;
  const activeLoans = (loansData as Loan[] | null) ?? [];
  const activeDeposits = (depositsData as Deposit[] | null) ?? [];
  const recentTransactions = (txData as Transaction[] | null) ?? [];

  const clients = profiles.filter((p) => p.role !== 'админ');
  const confirmedCount = clients.filter((p) => p.status !== 'неподтверждённый').length;
  const totalBalance = clients.reduce((sum, p) => sum + Number(p.balance), 0);
  const totalDebt = activeLoans.reduce((sum, l) => sum + Number(l.debt), 0);
  const totalDeposits = activeDeposits.reduce((sum, d) => sum + Number(d.body), 0);

  const nameById = new Map<number, Profile>(profiles.map((p) => [Number(p.id), p]));
  const party = (id: number | null) => {
    if (id === null) return 'Система';
    const p = nameById.get(Number(id));
    return p ? `${p.full_name} (@${p.login})` : `ID ${id}`;
  };

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader
        title="Админ-панель"
        description="Пользователи, начисления, статусы и ставки банка."
        action={
          <Badge variant="admin" className="mt-1 py-1.5">
            <ShieldCheck />
            админ
          </Badge>
        }
      />

      {/* Общая статистика */}
      <section aria-label="Общая статистика" className="grid grid-cols-2 gap-3">
        <StatCard
          icon={Users}
          label="Клиенты"
          value={String(clients.length)}
          hint={`Подтверждено: ${confirmedCount} · неподтверждённых: ${clients.length - confirmedCount}`}
          tone="bg-emerald-400/15 text-emerald-300"
        />
        <StatCard
          icon={Wallet}
          label="Средства клиентов"
          value={formatDims(totalBalance)}
          hint="Суммарно на балансах"
          tone="bg-sky-400/15 text-sky-300"
        />
        <StatCard
          icon={Landmark}
          label="Долг по кредитам"
          value={formatDims(totalDebt)}
          hint={`Активных кредитов: ${activeLoans.length}`}
          tone="bg-violet-400/15 text-violet-300"
        />
        <StatCard
          icon={PiggyBank}
          label="Сумма вкладов"
          value={formatDims(totalDeposits)}
          hint={`Активных вкладов: ${activeDeposits.length}`}
          tone="bg-amber-400/15 text-amber-300"
        />
      </section>

      {/* Ставки */}
      <Card className="p-5">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold tracking-tight">Ставки по продуктам</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Сейчас: кредиты — {formatRate(settings?.loan_rate ?? 20)} · вклады —{' '}
              {formatRate(settings?.deposit_rate ?? 8)}
            </p>
          </div>
        </div>
        <AdminRatesForm
          loanRate={Number(settings?.loan_rate ?? 20)}
          depositRate={Number(settings?.deposit_rate ?? 8)}
          lastAccrualDate={settings?.last_accrual_date ?? null}
        />
      </Card>

      {/* Пользователи */}
      <AdminUsers users={profiles} adminId={Number(me.id)} />

      {/* Последние операции всех пользователей */}
      <Card className="p-5">
        <div className="mb-3 flex items-center gap-2">
          <ReceiptText className="size-4 text-muted-foreground" />
          <h2 className="text-[15px] font-semibold tracking-tight">Последние операции</h2>
          <span className="ml-auto text-[11px] text-muted-foreground">все пользователи</span>
        </div>

        {recentTransactions.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-white/10 px-4 py-8 text-center text-sm text-muted-foreground">
            Операций ещё нет
          </p>
        ) : (
          <ul className="divide-y divide-white/[0.05]">
            {recentTransactions.map((tx) => (
              <li key={tx.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-[13.5px] font-medium leading-tight">{KIND_LABELS[tx.kind] ?? 'Операция'}</p>
                  <p className="amount shrink-0 whitespace-nowrap text-[13.5px] font-semibold leading-tight">
                    {formatDims(tx.amount)}
                  </p>
                </div>
                <p className="mt-1 truncate text-xs text-muted-foreground">
                  {party(tx.from_id)} <span className="text-muted-foreground/50">→</span> {party(tx.to_id)}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-muted-foreground/70">
                  {formatDateTime(tx.created_at)}
                  {tx.comment ? ` · «${tx.comment}»` : ''}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
