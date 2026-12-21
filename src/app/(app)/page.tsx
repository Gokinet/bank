import { ArrowLeftRight, ChevronRight, History, Landmark, PiggyBank, ShieldAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { BankCard } from '@/components/bank-card';
import { StatusBadge } from '@/components/status-badge';
import { TransactionList } from '@/components/transaction-list';
import { Card } from '@/components/ui/card';
import { formatDims } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import { isVerified, type FeedTransaction, type Profile } from '@/lib/types';

export const metadata: Metadata = {
  title: 'Главная',
};

const QUICK_ACTIONS = [
  { href: '/transfer', label: 'Перевод', icon: ArrowLeftRight, accent: 'from-emerald-300/20 to-emerald-500/5 text-emerald-300' },
  { href: '/credits', label: 'Кредит', icon: Landmark, accent: 'from-sky-400/20 to-sky-500/5 text-sky-300' },
  { href: '/deposits', label: 'Вклад', icon: PiggyBank, accent: 'from-violet-400/20 to-violet-500/5 text-violet-300' },
  { href: '/history', label: 'История', icon: History, accent: 'from-amber-400/20 to-amber-500/5 text-amber-300' },
];

export default async function DashboardPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const [{ data: profileData }, { data: feedData }] = await Promise.all([
    supabase.from('profiles').select('*').eq('auth_user_id', user.id).maybeSingle(),
    supabase.rpc('my_transactions', { p_kind: null, p_limit: 10, p_offset: 0 }),
  ]);

  const profile = profileData as Profile | null;
  if (!profile) redirect('/login');

  const transactions = (feedData as FeedTransaction[] | null) ?? [];
  const firstName = profile.full_name.trim().split(/\s+/)[0] || profile.login;

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Приветствие и статус */}
      <section className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">Личный кабинет</p>
          <h1 className="mt-1 truncate text-[22px] font-semibold leading-tight tracking-tight">
            Здравствуйте, {firstName}
          </h1>
        </div>
        <StatusBadge status={profile.status} className="mt-1 shrink-0 py-1.5" />
      </section>

      {/* Банковская карта */}
      <BankCard cardNumber={profile.card_number} holder={profile.full_name} />

      {/* Баланс и быстрые действия */}
      <Card className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Доступный баланс</p>
            <p className="amount mt-1.5 text-[34px] font-semibold leading-none tracking-tight" aria-label={`Баланс: ${formatDims(profile.balance)}`}>
              {formatDims(profile.balance)}
            </p>
            <p className="mt-2 text-xs text-muted-foreground">
              ID {profile.id} · <span className="text-foreground/70">@{profile.login}</span>
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-4 gap-2">
          {QUICK_ACTIONS.map(({ href, label, icon: Icon, accent }) => (
            <Link
              key={href}
              href={href}
              className="group flex flex-col items-center gap-2 rounded-2xl border border-white/[0.05] bg-white/[0.02] px-1 py-3 transition-colors hover:border-white/10 hover:bg-white/[0.05] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              <span className={`flex size-10 items-center justify-center rounded-2xl bg-gradient-to-br ${accent} transition-transform group-active:scale-95`}>
                <Icon className="size-[19px]" />
              </span>
              <span className="text-[11.5px] font-medium text-foreground/85">{label}</span>
            </Link>
          ))}
        </div>
      </Card>

      {/* Подсказка для неподтверждённых */}
      {!isVerified(profile.status) ? (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-400/15 bg-amber-400/[0.06] px-4 py-3">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-300" />
          <p className="text-xs leading-relaxed text-amber-100/80">
            Вам доступны переводы. Кредиты и вклады откроются, когда администратор подтвердит ваш статус.
          </p>
        </div>
      ) : null}

      {/* Последние операции */}
      <section>
        <div className="mb-2.5 flex items-center justify-between px-1">
          <h2 className="text-[15px] font-semibold tracking-tight">Последние операции</h2>
          <Link
            href="/history"
            className="inline-flex items-center gap-0.5 rounded-lg text-xs font-medium text-primary transition-opacity hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          >
            Все операции
            <ChevronRight className="size-3.5" />
          </Link>
        </div>
        <Card className="p-4">
          <TransactionList items={transactions} meId={profile.id} emptyText="Операций пока нет. Начните с перевода." />
        </Card>
      </section>
    </div>
  );
}
