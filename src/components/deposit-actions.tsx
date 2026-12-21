'use client';

import { LockKeyhole, PiggyBank, Plus } from 'lucide-react';
import { useState, useTransition, type FormEvent } from 'react';
import { toast } from 'sonner';

import { closeDepositAction, openDepositAction } from '@/app/actions/bank';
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
import { DEPOSIT_MIN, type Deposit } from '@/lib/types';

const Spinner = () => (
  <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
);

/* -------------------------------------------------------------------------- */
/*  Открыть вклад                                                             */
/* -------------------------------------------------------------------------- */

export function OpenDepositButton({ balance, depositRate }: { balance: number; depositRate: number }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const parsed = parseAmount(amount);
  const quickAmounts = [500, 1000, 5000].filter((value) => value <= balance && value >= DEPOSIT_MIN);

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
      setError('Введите корректную сумму вклада');
      return;
    }
    if (parsed < DEPOSIT_MIN) {
      setError(`Минимальная сумма вклада — ${formatDims(DEPOSIT_MIN)}`);
      return;
    }
    if (parsed > balance) {
      setError('Недостаточно средств на балансе');
      return;
    }
    setError(null);

    startTransition(async () => {
      const result = await openDepositAction(amount);
      if (result.ok) {
        toast.success(result.message ?? 'Вклад открыт');
        setOpen(false);
        setAmount('');
      } else {
        setError(result.error ?? 'Не удалось открыть вклад');
      }
    });
  }

  return (
    <>
      <Button size="lg" className="w-full" onClick={() => setOpen(true)}>
        <Plus />
        Открыть вклад
      </Button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Новый вклад</DialogTitle>
            <DialogDescription>
              Ставка {formatRate(depositRate)} годовых с ежедневной капитализацией. Минимум {formatDims(DEPOSIT_MIN)}.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <FormError message={error} />

            <div>
              <div className="flex items-baseline justify-between">
                <Label htmlFor="deposit-amount" className="field-label">
                  Сумма вклада
                </Label>
                <span className="text-[11px] text-muted-foreground">Доступно {formatDims(balance)}</span>
              </div>
              <AmountInput id="deposit-amount" value={amount} onChange={setAmount} disabled={pending} />
              {quickAmounts.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {quickAmounts.map((value) => (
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
              ) : null}
            </div>

            <div className="space-y-2 rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Ставка</span>
                <span className="font-medium">{formatRate(depositRate)} годовых</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Спишется с баланса</span>
                <span className="amount font-semibold text-primary">
                  {parsed !== null && parsed <= balance && parsed >= DEPOSIT_MIN ? formatDims(parsed) : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Остаток на балансе</span>
                <span className="amount font-medium">
                  {parsed !== null && parsed <= balance ? formatDims(balance - parsed) : '—'}
                </span>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-muted-foreground">
              Проценты начисляются ежедневно на сумму вклада: сумма × ставка / 100 / 365. Накопленные проценты
              прибавляются к вкладу и выплачиваются при закрытии.
            </p>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={pending}>
                Отмена
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? <Spinner /> : <PiggyBank />}
                {pending ? 'Открываем…' : 'Открыть вклад'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/*  Закрыть вклад                                                             */
/* -------------------------------------------------------------------------- */

export function CloseDepositButton({ deposit }: { deposit: Deposit }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const principal = Number(deposit.principal);
  const body = Number(deposit.body);
  const interest = Math.max(body - principal, 0);

  function handleOpenChange(next: boolean) {
    if (pending) return;
    setOpen(next);
    if (!next) setError(null);
  }

  function handleClose() {
    setError(null);
    startTransition(async () => {
      const result = await closeDepositAction(Number(deposit.id));
      if (result.ok) {
        toast.success(result.message ?? 'Вклад закрыт');
        setOpen(false);
      } else {
        setError(result.error ?? 'Не удалось закрыть вклад');
      }
    });
  }

  return (
    <>
      <Button size="lg" variant="secondary" className="w-full" onClick={() => setOpen(true)}>
        <LockKeyhole />
        Закрыть вклад
      </Button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Закрыть вклад #{deposit.id}?</DialogTitle>
            <DialogDescription>
              Вклад закроется сразу. Тело вклада и все накопленные проценты вернутся на баланс.
            </DialogDescription>
          </DialogHeader>

          <FormError message={error} />

          <div className="space-y-2.5 rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Тело вклада</span>
              <span className="amount font-medium">{formatDims(principal)}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Накопленные проценты</span>
              <span className="amount font-medium text-emerald-300">+{formatDims(interest)}</span>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] pt-2.5">
              <span className="text-muted-foreground">Вернётся на баланс</span>
              <span className="amount text-[17px] font-semibold text-primary">{formatDims(body)}</span>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={pending}>
              Отмена
            </Button>
            <Button onClick={handleClose} disabled={pending}>
              {pending ? <Spinner /> : <LockKeyhole />}
              {pending ? 'Закрываем…' : 'Закрыть вклад'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
