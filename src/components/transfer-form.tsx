'use client';

import { ArrowUpRight, Info } from 'lucide-react';
import { useState, useTransition, type FormEvent } from 'react';
import { toast } from 'sonner';

import { transferAction } from '@/app/actions/bank';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { formatDims, formatNumber, parseAmount } from '@/lib/format';
import { COMMENT_MAX } from '@/lib/validation';

const QUICK_AMOUNTS = [100, 500, 1000, 5000];

/** Форма перевода: получатель (карта/логин/ID), сумма, комментарий и диалог подтверждения. */
export function TransferForm({ balance }: { balance: number }) {
  const [recipient, setRecipient] = useState('');
  const [amount, setAmount] = useState('');
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const parsed = parseAmount(amount);

  function validate(): string | null {
    if (!recipient.trim()) return 'Укажите номер карты, логин или ID получателя';
    if (parsed === null) return 'Введите корректную сумму (не более двух знаков после запятой)';
    if (parsed < 1) return 'Минимальная сумма перевода — 1,00 D₽';
    if (parsed > balance) return 'Недостаточно средств на балансе';
    if (comment.trim().length > COMMENT_MAX) return `Комментарий не должен превышать ${COMMENT_MAX} символов`;
    return null;
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setConfirmOpen(true);
  }

  function handleConfirm() {
    if (parsed === null) return;
    startTransition(async () => {
      const result = await transferAction({ recipient, amount, comment });
      setConfirmOpen(false);

      if (result.ok) {
        const to = result.data ? ` · ${result.data.toName} (@${result.data.toLogin})` : '';
        toast.success(`Перевод ${formatDims(parsed)} выполнен${to}`);
        setRecipient('');
        setAmount('');
        setComment('');
        setError(null);
      } else {
        const message = result.error ?? 'Не удалось выполнить перевод';
        setError(message);
        toast.error(message);
      }
    });
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="surface space-y-5 p-5" noValidate>
        <FormError message={error} />

        <div>
          <Label htmlFor="recipient" className="field-label">
            Получатель
          </Label>
          <Input
            id="recipient"
            name="recipient"
            placeholder="Карта, логин или ID"
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={40}
            aria-describedby="recipient-hint"
            disabled={pending}
          />
          <p id="recipient-hint" className="mt-1.5 flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
            <Info className="mt-px size-3.5 shrink-0" />
            Одно поле: 16 цифр номера карты, логин (например, ivan) или числовой ID (например, 1).
          </p>
        </div>

        <div>
          <div className="flex items-baseline justify-between">
            <Label htmlFor="amount" className="field-label">
              Сумма
            </Label>
            <span className="text-[11px] text-muted-foreground">
              Доступно: <span className="amount text-foreground/80">{formatDims(balance)}</span>
            </span>
          </div>
          <AmountInput id="amount" value={amount} onChange={setAmount} disabled={pending} aria-describedby="amount-hint" />
          <p id="amount-hint" className="mt-1.5 text-xs text-muted-foreground">
            Минимум 1,00 D₽. Комиссия не взимается.
          </p>

          {balance >= 1 ? (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {QUICK_AMOUNTS.filter((value) => value <= balance).map((value) => (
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
              <button
                type="button"
                onClick={() => setAmount(String(balance))}
                disabled={pending}
                className="rounded-full border border-primary/25 bg-primary/[0.08] px-3 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/[0.15] disabled:opacity-50"
              >
                Весь баланс
              </button>
            </div>
          ) : null}
        </div>

        <div>
          <div className="flex items-baseline justify-between">
            <Label htmlFor="comment" className="field-label">
              Комментарий
            </Label>
            <span className="text-[11px] text-muted-foreground">
              {comment.length}/{COMMENT_MAX}
            </span>
          </div>
          <Textarea
            id="comment"
            name="comment"
            placeholder="Необязательно"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={COMMENT_MAX}
            disabled={pending}
          />
        </div>

        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          <ArrowUpRight />
          Перевести
        </Button>
      </form>

      <Dialog open={confirmOpen} onOpenChange={(open) => !pending && setConfirmOpen(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Подтвердите перевод</DialogTitle>
            <DialogDescription>Проверьте данные. Операция сразу изменит баланс и будет записана в историю.</DialogDescription>
          </DialogHeader>

          <div className="space-y-2.5 rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4 text-sm">
            <div className="flex items-start justify-between gap-4">
              <span className="text-muted-foreground">Получатель</span>
              <span className="break-all text-right font-medium">{recipient.trim()}</span>
            </div>
            <div className="flex items-start justify-between gap-4">
              <span className="text-muted-foreground">Сумма перевода</span>
              <span className="amount text-right text-[17px] font-semibold text-primary">
                {parsed !== null ? formatDims(parsed) : '—'}
              </span>
            </div>
            {comment.trim() ? (
              <div className="flex items-start justify-between gap-4">
                <span className="text-muted-foreground">Комментарий</span>
                <span className="break-words text-right text-foreground/90">{comment.trim()}</span>
              </div>
            ) : null}
            {parsed !== null ? (
              <div className="flex items-start justify-between gap-4 border-t border-white/[0.06] pt-2.5">
                <span className="text-muted-foreground">Остаток после перевода</span>
                <span className="amount text-right font-medium">{formatDims(Math.max(balance - parsed, 0))}</span>
              </div>
            ) : null}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={pending}>
              Отмена
            </Button>
            <Button onClick={handleConfirm} disabled={pending}>
              {pending ? (
                <span
                  aria-hidden="true"
                  className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent"
                />
              ) : null}
              {pending ? 'Отправляем…' : 'Подтвердить'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
