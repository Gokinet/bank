'use client';

import { CalendarClock, Save } from 'lucide-react';
import { useState, useTransition, type FormEvent } from 'react';
import { toast } from 'sonner';

import { adminSetRatesAction } from '@/app/actions/admin';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatDate, parseAmount, sanitizeAmountInput } from '@/lib/format';

interface AdminRatesFormProps {
  loanRate: number;
  depositRate: number;
  lastAccrualDate: string | null;
}

/** Форма изменения ставок. Применяется к новым кредитам и вкладам. */
export function AdminRatesForm({ loanRate, depositRate, lastAccrualDate }: AdminRatesFormProps) {
  const [loan, setLoan] = useState(String(loanRate));
  const [deposit, setDeposit] = useState(String(depositRate));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const loanValue = parseAmount(loan);
    const depositValue = parseAmount(deposit);

    if (loanValue === null || depositValue === null) {
      setError('Введите корректные ставки: число от 0 до 100, не более двух знаков после запятой');
      return;
    }
    if (loanValue > 100 || depositValue > 100) {
      setError('Ставка не может быть больше 100%');
      return;
    }
    setError(null);

    startTransition(async () => {
      const result = await adminSetRatesAction({ loanRate: loan, depositRate: deposit });
      if (result.ok) {
        toast.success(
          `Ставки обновлены: кредиты — ${loanValue}%, вклады — ${depositValue}%`,
        );
      } else {
        setError(result.error ?? 'Не удалось сохранить ставки');
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <FormError message={error} />

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="loan-rate" className="field-label">
            Кредиты
          </Label>
          <div className="relative">
            <Input
              id="loan-rate"
              name="loan-rate"
              inputMode="decimal"
              autoComplete="off"
              value={loan}
              disabled={pending}
              onChange={(e) => setLoan(sanitizeAmountInput(e.target.value))}
              className="amount pr-9 text-[17px] font-semibold"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground"
            >
              %
            </span>
          </div>
        </div>

        <div>
          <Label htmlFor="deposit-rate" className="field-label">
            Вклады
          </Label>
          <div className="relative">
            <Input
              id="deposit-rate"
              name="deposit-rate"
              inputMode="decimal"
              autoComplete="off"
              value={deposit}
              disabled={pending}
              onChange={(e) => setDeposit(sanitizeAmountInput(e.target.value))}
              className="amount pr-9 text-[17px] font-semibold"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground"
            >
              %
            </span>
          </div>
        </div>
      </div>

      <p className="text-xs leading-relaxed text-muted-foreground">
        Годовые ставки, от 0 до 100%. Новые значения применяются только к новым кредитам и вкладам — ставка
        фиксируется в момент выдачи или открытия.
      </p>

      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? (
          <span
            aria-hidden="true"
            className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent"
          />
        ) : (
          <Save />
        )}
        {pending ? 'Сохраняем…' : 'Сохранить ставки'}
      </Button>

      <div className="flex items-start gap-2 rounded-2xl border border-white/[0.05] bg-white/[0.02] px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
        <CalendarClock className="mt-0.5 size-3.5 shrink-0 text-sky-300/80" />
        <span>
          {lastAccrualDate
            ? `Последнее начисление процентов: ${formatDate(`${lastAccrualDate}T00:00:00Z`)}. Следующее — в 00:05 UTC.`
            : 'Начисление процентов ещё не запускалось. Оно выполняется ежедневно в 00:05 UTC (pg_cron).'}
        </span>
      </div>
    </form>
  );
}
