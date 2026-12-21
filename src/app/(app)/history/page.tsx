import { ChevronLeft, ChevronRight, ListFilter } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { PageHeader } from '@/components/page-header';
import { TransactionList } from '@/components/transaction-list';
import { Card } from '@/components/ui/card';
import { createClient } from '@/lib/supabase/server';
import {
  KIND_LABELS,
  TRANSACTION_KINDS,
  type FeedTransaction,
  type Profile,
  type TransactionKind,
} from '@/lib/types';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'История операций',
};

const PAGE_SIZE = 15;

interface HistoryPageProps {
  searchParams: { kind?: string; page?: string };
}

function buildHref(kind: TransactionKind | null, page: number): string {
  const params = new URLSearchParams();
  if (kind) params.set('kind', kind);
  if (page > 1) params.set('page', String(page));
  const query = params.toString();
  return query ? `/history?${query}` : '/history';
}

export default async function HistoryPage({ searchParams }: HistoryPageProps) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profileData } = await supabase.from('profiles').select('*').eq('auth_user_id', user.id).maybeSingle();
  const profile = profileData as Profile | null;
  if (!profile) redirect('/login');

  const kind = TRANSACTION_KINDS.includes(searchParams.kind as TransactionKind)
    ? (searchParams.kind as TransactionKind)
    : null;

  const parsedPage = Number.parseInt(searchParams.page ?? '1', 10);
  const page = Number.isFinite(parsedPage) && parsedPage > 0 ? Math.min(parsedPage, 100000) : 1;

  const { data, error } = await supabase.rpc('my_transactions', {
    p_kind: kind,
    p_limit: PAGE_SIZE,
    p_offset: (page - 1) * PAGE_SIZE,
  });

  const items = (data as FeedTransaction[] | null) ?? [];
  const total = Number(items[0]?.total_count ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="animate-fade-in">
      <PageHeader title="История операций" description="Все переводы, начисления, кредиты и вклады." />

      {/* Фильтр по типу */}
      <div className="-mx-4 mb-4 overflow-x-auto px-4 no-scrollbar">
        <div className="flex w-max items-center gap-1.5">
          <Link
            href={buildHref(null, 1)}
            scroll={false}
            className={cn(
              'inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors',
              kind === null
                ? 'border-primary/40 bg-primary/15 text-primary'
                : 'border-white/[0.07] bg-white/[0.03] text-muted-foreground hover:text-foreground',
            )}
          >
            <ListFilter className="size-3.5" />
            Все
          </Link>
          {TRANSACTION_KINDS.map((k) => (
            <Link
              key={k}
              href={buildHref(k, 1)}
              scroll={false}
              className={cn(
                'inline-flex h-9 items-center rounded-full border px-3.5 text-[13px] font-medium transition-colors',
                kind === k
                  ? 'border-primary/40 bg-primary/15 text-primary'
                  : 'border-white/[0.07] bg-white/[0.03] text-muted-foreground hover:text-foreground',
              )}
            >
              {KIND_LABELS[k]}
            </Link>
          ))}
        </div>
      </div>

      <div className="mb-2.5 flex items-center justify-between px-1 text-xs text-muted-foreground">
        <span>{kind ? `Тип: ${KIND_LABELS[kind]}` : 'Все типы операций'}</span>
        <span className="amount">Найдено: {total}</span>
      </div>

      <Card className="p-4">
        {error ? (
          <p className="px-5 py-10 text-center text-sm text-muted-foreground">
            Не удалось загрузить операции. Обновите страницу.
          </p>
        ) : (
          <TransactionList
            items={items}
            meId={Number(profile.id)}
            emptyText={
              kind
                ? `Операций типа «${KIND_LABELS[kind]}» пока нет`
                : 'Операций пока нет. Начните с перевода или откройте вклад.'
            }
          />
        )}
      </Card>

      {/* Пагинация */}
      {total > 0 ? (
        <nav aria-label="Пагинация" className="mt-4 flex items-center justify-between gap-3">
          {page > 1 ? (
            <Link
              href={buildHref(kind, Math.min(page - 1, totalPages))}
              className="inline-flex h-10 items-center gap-1 rounded-2xl border border-white/10 bg-white/[0.03] px-4 text-sm font-medium text-foreground/85 transition-colors hover:bg-white/[0.07]"
            >
              <ChevronLeft className="size-4" />
              Назад
            </Link>
          ) : (
            <span className="inline-flex h-10 cursor-not-allowed items-center gap-1 rounded-2xl border border-white/[0.05] px-4 text-sm font-medium text-muted-foreground/40">
              <ChevronLeft className="size-4" />
              Назад
            </span>
          )}

          <span className="amount text-xs text-muted-foreground">
            Стр. {Math.min(page, totalPages)} из {totalPages}
          </span>

          {page < totalPages ? (
            <Link
              href={buildHref(kind, page + 1)}
              className="inline-flex h-10 items-center gap-1 rounded-2xl border border-white/10 bg-white/[0.03] px-4 text-sm font-medium text-foreground/85 transition-colors hover:bg-white/[0.07]"
            >
              Вперёд
              <ChevronRight className="size-4" />
            </Link>
          ) : (
            <span className="inline-flex h-10 cursor-not-allowed items-center gap-1 rounded-2xl border border-white/[0.05] px-4 text-sm font-medium text-muted-foreground/40">
              Вперёд
              <ChevronRight className="size-4" />
            </span>
          )}
        </nav>
      ) : null}
    </div>
  );
}
