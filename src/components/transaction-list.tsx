import type { LucideIcon } from 'lucide-react';
import { ArrowDownLeft, ArrowUpRight, Landmark, PiggyBank, ReceiptText, Sprout, Wallet } from 'lucide-react';

import { KIND_LABELS, type FeedTransaction, type TransactionKind } from '@/lib/types';
import { formatDateTime, formatSignedDims } from '@/lib/format';
import { cn } from '@/lib/utils';

const KIND_ICON: Record<TransactionKind, LucideIcon> = {
  transfer: ArrowUpRight,
  admin_credit: Wallet,
  loan_out: Landmark,
  loan_repay: ReceiptText,
  deposit_open: PiggyBank,
  deposit_close: Sprout,
  deposit_interest: ArrowDownLeft,
};

const INCOMING_KINDS: TransactionKind[] = ['admin_credit', 'loan_out', 'deposit_close', 'deposit_interest'];

/** Входящая ли операция для пользователя meId. */
export function isIncoming(tx: Pick<FeedTransaction, 'kind' | 'from_id' | 'to_id'>, meId: number): boolean {
  if (INCOMING_KINDS.includes(tx.kind)) {
    // Начисление админом самому себе — тоже входящее.
    return tx.to_id === meId;
  }
  return tx.to_id === meId && tx.from_id !== meId;
}

/** Понятное описание контрагента операции. */
function counterparty(tx: FeedTransaction, incoming: boolean, meId: number): string {
  const from = tx.from_name ? `${tx.from_name}${tx.from_login ? ` (@${tx.from_login})` : ''}` : null;
  const to = tx.to_name ? `${tx.to_name}${tx.to_login ? ` (@${tx.to_login})` : ''}` : null;

  switch (tx.kind) {
    case 'transfer':
      return incoming ? `от ${from ?? 'отправителя'}` : `для ${to ?? 'получателя'}`;
    case 'admin_credit':
      return tx.to_id === meId
        ? `от ${from ?? 'администратора'}`
        : `пользователю ${to ?? '—'}`;
    case 'loan_out':
      return 'зачисление на баланс';
    case 'loan_repay':
      return 'погашение основного долга';
    case 'deposit_open':
      return 'перевод на вклад';
    case 'deposit_close':
      return 'возврат тела вклада и процентов';
    case 'deposit_interest':
      return 'капитализация на вклад';
    default:
      return '';
  }
}

interface TransactionListProps {
  items: FeedTransaction[];
  meId: number;
  /** Показывать ли имя контрагента (в админ-таблице не нужно). */
  showCounterparty?: boolean;
  emptyText?: string;
  className?: string;
}

/** Список операций: иконка, название, контрагент/комментарий, дата и сумма со знаком. */
export function TransactionList({
  items,
  meId,
  showCounterparty = true,
  emptyText = 'Операций пока нет',
  className,
}: TransactionListProps) {
  if (items.length === 0) {
    return (
      <div className={cn('flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/10 px-4 py-10 text-center', className)}>
        <div className="flex size-11 items-center justify-center rounded-2xl bg-white/[0.04] text-muted-foreground">
          <ReceiptText className="size-5" />
        </div>
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      </div>
    );
  }

  return (
    <ul className={cn('divide-y divide-white/[0.05]', className)}>
      {items.map((tx) => {
        const incoming = isIncoming(tx, meId);
        const Icon = KIND_ICON[tx.kind] ?? ArrowUpRight;
        const subtitle = showCounterparty
          ? counterparty(tx, incoming, meId)
          : tx.from_name || tx.to_name
            ? `${tx.from_name ?? 'Система'} → ${tx.to_name ?? 'Система'}`
            : null;

        return (
          <li key={tx.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
            <div
              className={cn(
                'flex size-10 shrink-0 items-center justify-center rounded-2xl',
                incoming ? 'bg-emerald-500/[0.12] text-emerald-300' : 'bg-white/[0.05] text-foreground/70',
              )}
            >
              <Icon className="size-[18px]" />
            </div>

            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-medium leading-tight">{KIND_LABELS[tx.kind] ?? 'Операция'}</p>
              {subtitle ? (
                <p className="mt-0.5 truncate text-xs text-muted-foreground">{subtitle}</p>
              ) : null}
              {tx.comment ? (
                <p className="mt-0.5 truncate text-xs text-muted-foreground/70">«{tx.comment}»</p>
              ) : null}
            </div>

            <div className="shrink-0 text-right">
              <p
                className={cn(
                  'amount whitespace-nowrap text-[14px] font-semibold leading-tight',
                  incoming ? 'text-emerald-300' : 'text-foreground',
                )}
              >
                {formatSignedDims(incoming ? Math.abs(Number(tx.amount)) : -Math.abs(Number(tx.amount)))}
              </p>
              <p className="mt-0.5 whitespace-nowrap text-[11px] text-muted-foreground">
                {formatDateTime(tx.created_at)}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
