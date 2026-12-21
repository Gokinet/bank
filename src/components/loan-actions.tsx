'use client';

import { HandCoins, Landmark } from 'lucide-react';
import { useState, useTransition, type FormEvent } from 'react';
import { toast } from 'sonner';

import { repayLoanAction, takeLoanAction } from '@/app/actions/bank';
import { AmountInput } from '@/components/amount-input';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { formatDims, formatNumber, formatRate, parseAmount } from '@/lib/format';
import { LOAN_LIMIT, type ActionResult, type Loan } from '@/lib/types';

const Spinner = () => (
  <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
);

/* -------------------------------------------------------------------------- */
/*  Взять кредит                                                              */
/* -------------------------------------------------------------------------- */

export function TakeLoanButton({ loanRate }: { loanRate: number }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const parsed = parseAmount(amount);

  function handleOpenChange(next: boolean) {
    if (pending) return;
    setOpen(next);
    if (!next) {
      setError(null);
      setAmount('');
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (parsed === null) {
      setError('Введите корректную сумму кредита');
      return;
    }
    if (parsed < 1) {
      setError('Минимальная сумма кредита — 1,00 D₽');
      return;
    }
    if (parsed > LOAN_LIMIT) {
      setError(`Максимальная сумма кредита — ${formatDims(LOAN_LIMIT)}`);
      return;
    }
    setError(null);

    startTransition(async () => {
      const result: ActionResult = await takeLoanAction(amount);
      if (result.ok) {
        toast.success(result.message ?? 'Кредит выдан');
        setOpen(false);
        setAmount('');
      } else {
        setError(result.error ?? 'Не удалось взять кредит');
      }
    });
  }

  return (
    <>
      <Button size="lg" className="w-full" onClick={() => setOpen(true)}>
        <HandCoins />
        Взять кредит
      </Button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Новый кредит</DialogTitle>
            <DialogDescription>
              Ставка {formatRate(loanRate)} годовых фиксируется на момент выдачи. Максимум {formatDims(LOAN_LIMIT)}.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <FormError message={error} />

            <div>
              <div className="flex items-baseline justify-between">
                <Label htmlFor="loan-amount" className="field-label">
                  Сумма кредита
                </Label>
                <span className="text-[11px] text-muted-foreground">Лимит {formatDims(LOAN_LIMIT)}</span>
              </div>
              <AmountInput id="loan-amount" value={amount} onChange={setAmount} disabled={pending} />
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {[10000, 50000, LOAN_LIMIT].map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setAmount(String(value))}
                    disabled={pending}
                    className="amount rounded-full border border-white/[0.07] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-foreground/80 transition-colors hover:border-primary/40 hover:text-primary disabled:opacity-50"
                  >
                    {formatNumber(value, { minFractionDigits: 0, maxFractionDigits: 0 })} D₽
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Ставка</span>
                <span className="font-medium">{formatRate(loanRate)} годовых</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">На баланс поступит</span>
                <span className="amount font-semibold text-primary">{parsed !== null && parsed <= LOAN_LIMIT ? formatDims(parsed) : '—'}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Долг сразу после выдачи</span>
                <span className="amount font-medium">{parsed !== null && parsed <= LOAN_LIMIT ? formatDims(parsed) : '—'}</span>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-muted-foreground">
              Проценты начисляются ежедневно на остаток долга по формуле: долг × ставка / 100 / 365. Погашать можно
              частями в любой момент.
            </p>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={pending}>
                Отмена
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? <Spinner /> : <Landmark />}
                {pending ? 'Оформляем…' : 'Взять кредит'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/*  Погасить кредит                                                           */
/* -------------------------------------------------------------------------- */

export function RepayLoanButton({ loan, balance }: { loan: Loan; balance: number }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const debt = Number(loan.debt);
  const parsed = parseAmount(amount);
  const maxAvailable = Math.min(debt, balance);
  const willPay = parsed === null ? null : Math.min(parsed, debt);
  const remaining = willPay === null ? null : Math.max(debt - willPay, 0);

  function handleOpenChange(next: boolean) {
    if (pending) return;
    setOpen(next);
    if (!next) {
      setError(null);
      setAmount('');
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (parsed === null) {
      setError('Введите корректную сумму погашения');
      return;
    }
    if (parsed < 0.01) {
      setError('Сумма погашения должна быть больше нуля');
      return;
    }
    if (parsed > balance) {
      setError('Недостаточно средств на балансе');
      return;
    }
    setError(null);

    startTransition(async () => {
      const result = await repayLoanAction(amount);
      if (result.ok) {
        toast.success(result.message ?? 'Платёж принят');
        setOpen(false);
        setAmount('');
      } else {
        setError(result.error ?? 'Не удалось погасить кредит');
      }
    });
  }

  return (
    <>
      <Button size="lg" className="w-full" onClick={() => setOpen(true)}>
        <HandCoins />
        Погасить кредит
      </Button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Погашение кредита #{loan.id}</DialogTitle>
            <DialogDescription>
              Долг: {formatDims(debt)} · Баланс: {formatDims(balance)}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <FormError message={error} />

            <div>
              <div className="flex items-baseline justify-between">
                <Label htmlFor="repay-amount" className="field-label">
                  Сумма платежа
                </Label>
                <span className="text-[11px] text-muted-foreground">Доступно {formatDims(balance)}</span>
              </div>
              <AmountInput id="repay-amount" value={amount} onChange={setAmount} disabled={pending} />
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {maxAvailable > 0 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setAmount(String(Math.min(maxAvailable, debt)))}
                      disabled={pending}
                      className="rounded-full border border-primary/25 bg-primary/[0.08] px-3 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/[0.15] disabled:opacity-50"
                    >
                      {debt <= balance ? 'Погасить полностью' : 'Максимально возможный платёж'}
                    </button>
                    {[Math.round(debt / 2 * 100) / 100, 1000].filter((v, i, arr) => v > 0 && v <= maxAvailable && v !== maxAvailable && arr.indexOf(v) === i).map((value) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setAmount(String(value))}
                        disabled={pending}
                        className="amount rounded-full border border-white/[0.07] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-foreground/80 transition-colors hover:border-primary/40 hover:text-primary disabled:opacity-50"
                      >
                        {formatNumber(value, { minFractionDigits: 0, maxFractionDigits: 2 })} D₽
                      </button>
                    ))}
                  </>
                ) : null}
              </div>
            </div>

            <div className="space-y-2 rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Спишется с баланса</span>
                <span className="amount font-semibold text-primary">{willPay !== null ? formatDims(willPay) : '—'}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Остаток долга</span>
                <span className="amount font-medium">{remaining !== null ? formatDims(remaining) : '—'}</span>
              </div>
              {parsed !== null && parsed > debt ? (
                <p className="text-xs text-muted-foreground">
                  Сумма больше долга — спишется только {formatDims(debt)}, остаток останется на балансе.
                </p>
              ) : null}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={pending}>
                Отмена
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? <Spinner /> : <HandCoins />}
                {pending ? 'Вносим платёж…' : 'Погасить'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
